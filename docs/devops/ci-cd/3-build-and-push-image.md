---
sidebar_position: 3
slug: build-and-push-image
title: Build and Push the Image
description: Turn the verified commit into one signed image digest in GHCR — buildx caching, metadata tags, least-privilege permissions, scanning, and passing the digest to later jobs.
---

# Build and Push the Image

The tests proved the code works. The image is the artifact that will actually run, so it must be built **once**, identified by a **digest**, and made available to every environment.

## The job

```yaml title=".github/workflows/ci.yml (jobs.image)"
  image:
    needs: [lint, test, integration]
    if: github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
      id-token: write
    outputs:
      digest: ${{ steps.build.outputs.digest }}
    steps:
      - uses: actions/checkout@v4

      - uses: docker/setup-buildx-action@v3

      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - id: meta
        uses: docker/metadata-action@v5
        with:
          images: ghcr.io/${{ github.repository_owner }}/checkout-api
          tags: |
            type=sha,format=long
            type=ref,event=branch
            type=semver,pattern={{version}}

      - id: build
        uses: docker/build-push-action@v6
        with:
          context: .
          push: ${{ github.event_name != 'pull_request' }}
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
          provenance: mode=max
          sbom: true
```

## Why each part exists

### `needs` makes the artifact conditional on evidence

The image is built only after lint, unit, and integration pass. A broken commit never produces a pushable artifact, which means the registry never contains something you would not deploy.

### Per-job permissions

The workflow-level token is read-only. This job elevates to exactly what it needs:

| Permission | Why |
|---|---|
| `contents: read` | Checkout |
| `packages: write` | Push to GHCR |
| `id-token: write` | Keyless signing and provenance |

Elevation belongs on the job, not on the workflow. A compromised test step should not be able to push images.

### `docker/metadata-action` handles tags

It produces tags from the git ref and SHA and applies OCI labels (source, revision, version, created). The important part is the **SHA tag**: it makes an image traceable to a commit without trusting a human-written version number.

`:latest` is deliberately absent. It adds nothing that a digest does not, and it invites someone to deploy "whatever is latest".

### `cache-from` and `cache-to`

`type=gha` stores BuildKit layers in the GitHub Actions cache, scoped to the branch. Combined with the Dockerfile ordering from module 2, a source-only change reuses the base, dependency, and module layers.

`mode=max` caches intermediate stages too, which matters for multi-stage builds. The cost is cache storage; set a retention or scope policy if it grows.

### `provenance` and `sbom`

`provenance: mode=max` records the build inputs and builder. `sbom: true` attaches a Software Bill of Materials. Both travel with the digest, so the evidence from module 2 is produced automatically instead of by hand.

### The `if` condition

Pull requests from forks should not receive push credentials. The condition limits the push path, and branch protection plus environment rules keep the rest honest. This is also why the job does not run on every PR from a fork — it still builds, but without pushing.

## Scan and sign the pushed digest

```yaml title=".github/workflows/ci.yml (jobs.supply-chain)"
  supply-chain:
    needs: image
    if: github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: read
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: sigstore/cosign-installer@v3

      - name: Scan
        uses: aquasecurity/trivy-action@0.24.0
        with:
          image-ref: ghcr.io/${{ github.repository_owner }}/checkout-api@${{ needs.image.outputs.digest }}
          severity: HIGH,CRITICAL
          exit-code: '1'
          ignore-unfixed: true

      - name: Sign
        run: |
          cosign sign --yes \
            ghcr.io/${{ github.repository_owner }}/checkout-api@${{ needs.image.outputs.digest }}
```

The digest flows from `jobs.image.outputs.digest`. Nothing downstream needs to know the tag, the branch, or the commit — only the content address.

:::warning Scan the pushed digest, not a local build
A local build can differ from what was pushed if the base image moved between steps. Scanning the digest guarantees you scanned the bytes that will run.
:::

## Multi-architecture images

Developers on Apple silicon and nodes on amd64 need the same logical image:

```yaml
      - uses: docker/build-push-action@v6
        with:
          platforms: linux/amd64,linux/arm64
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

This produces a **manifest list**: one tag and one digest that resolve to per-architecture images. Cross-compilation is usually faster than emulation; for Go, `GOARCH` handles it natively.

## Concurrency: do not deploy an older build over a newer one

```yaml
concurrency:
  group: image-${{ github.ref }}
  cancel-in-progress: true
```

For build jobs, cancellation is a feature — a superseded commit should not finish. For **deployment** jobs, the opposite is true: never cancel a deploy halfway. Use a separate group and `cancel-in-progress: false` (next page).

## Common failures

| Symptom | Cause | Fix |
|---|---|---|
| `denied: permission_denied` on push | Missing `packages: write` or wrong image path | Check job permissions and the `images:` value |
| `unauthorized` on login | `GITHUB_TOKEN` not passed, or fork PR | Guard the push; use environment credentials for forks |
| Cache never hits | Different cache scope per branch, or Dockerfile order | Use `mode=max`; copy manifests before source |
| Digest is empty | `push: false` | Only consume the digest when pushing |
| Scan fails on base image CVEs | Unfixed findings | `ignore-unfixed: true`, or change base image |

## Lab: build a digest, break the tag

```sh
# 1. Push a commit and find the image job's digest in the run summary
# 2. Pull exactly that digest
docker pull ghcr.io/<owner>/checkout-api@sha256:<digest>

# 3. Notice the tag and digest are different references
docker inspect -f '{{index .RepoDigests 0}}' ghcr.io/<owner>/checkout-api:sha-<short>

# 4. Change the tag to point somewhere else (simulate a moving tag)
docker tag ghcr.io/<owner>/checkout-api@sha256:<digest> ghcr.io/<owner>/checkout-api:latest
docker push ghcr.io/<owner>/checkout-api:latest

# 5. Deploy by digest and confirm a tag move cannot affect it
docker pull ghcr.io/<owner>/checkout-api@sha256:<digest>
```

## Checklist

- [ ] The image job depends on all test jobs.
- [ ] Permissions are granted per job, not workflow-wide.
- [ ] Images are tagged with the commit SHA and pushed by digest.
- [ ] BuildKit cache is enabled and scoped sensibly.
- [ ] Provenance and an SBOM are attached.
- [ ] The pushed digest is scanned and signed.
- [ ] Pull requests build without pushing.
- [ ] `latest` is not used for deployment.

Next: [promote the digest through environments](/docs/devops/ci-cd/environments-and-promotion).
