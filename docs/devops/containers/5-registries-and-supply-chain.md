---
sidebar_position: 5
slug: registries-and-supply-chain
title: Registries and the Supply Chain
description: Tags versus digests, pushing to GHCR, scanning for vulnerabilities, generating an SBOM, signing with cosign, and deploying by digest.
---

# Registries and the Supply Chain

An image on a laptop is not deliverable. A registry turns it into something every environment can pull, identify, and verify. This page covers distribution and the four pieces of evidence that make an image trustworthy: **digest, scan, SBOM, signature**.

## Tags are pointers; digests are identity

```sh
docker build -t checkout-api:1.8.0 .
docker push ghcr.io/acme/checkout-api:1.8.0
```

`1.8.0` is a human-readable tag. It can be moved to different bytes at any time, by anyone with push access. The digest cannot:

```sh
docker inspect -f '{{index .RepoDigests 0}}' ghcr.io/acme/checkout-api:1.8.0
# ghcr.io/acme/checkout-api@sha256:4b1e8c…
```

| Reference | Mutability | Use for |
|---|---|---|
| `:latest` | Moves constantly | Local experiments only |
| `:1.8.0` | Mutable in principle | Human communication, release notes |
| `:1.8.0-git9f2c1a` | Mutable, but traceable | CI build output |
| `@sha256:…` | Immutable | **Every deployment manifest** |

A useful convention is to push both a version tag and the git SHA, and deploy only the digest:

```sh
IMAGE=ghcr.io/acme/checkout-api
SHA=$(git rev-parse --short HEAD)

docker build -t "$IMAGE:1.8.0-$SHA" .
docker push "$IMAGE:1.8.0-$SHA"
DIGEST=$(docker inspect -f '{{index .RepoDigests 0}}' "$IMAGE:1.8.0-$SHA" | cut -d@ -f2)
echo "deploy $IMAGE@$DIGEST"
```

That `deploy` line is the contract with module 3 and module 6: the pipeline promotes a digest, and the deployment system records which one.

## Pushing to GitHub Container Registry

```sh
echo "$GITHUB_TOKEN" | docker login ghcr.io -u vinaykagithapu --password-stdin
docker tag checkout-api:1.8.0 ghcr.io/acme/checkout-api:1.8.0
docker push ghcr.io/acme/checkout-api:1.8.0
```

The token needs `write:packages` (and `read:packages` to pull). In GitHub Actions, `GITHUB_TOKEN` works if the workflow declares `packages: write`:

```yaml
permissions:
  contents: read
  packages: write
  id-token: write      # for keyless signing
```

Make the package private unless it is genuinely public, and set a retention policy: keeping every nightly build forever is how registries become expensive.

## Evidence 1: a vulnerability scan

Scanning answers "does this image contain packages with known CVEs?" — not "is this image safe".

```sh
trivy image --severity HIGH,CRITICAL --exit-code 1 ghcr.io/acme/checkout-api:1.8.0
```

Practical rules:

- **Scan the final image**, not the build stage. The builder's CVEs do not ship.
- **Gate on fixable HIGH/CRITICAL** findings, not on the total count. An unfixable CVE in a base image needs a different response (accept, mitigate, or change base).
- **Rescan on a schedule.** A clean image today has CVEs next month; the artifact did not change, the database did.
- **Fail the build**, do not just warn. A report nobody reads is not a control.

## Evidence 2: an SBOM

A Software Bill of Materials lists every package and version in the image. It is what lets you answer "are we affected?" in minutes when the next Log4Shell lands.

```sh
syft ghcr.io/acme/checkout-api:1.8.0 -o spdx-json > checkout-api.spdx.json
grype sbom:checkout-api.spdx.json
```

Attach it to the image as an attestation so it travels with the digest:

```sh
cosign attach sbom --sbom checkout-api.spdx.json ghcr.io/acme/checkout-api@sha256:4b1e…
```

## Evidence 3: a signature

Signing binds an identity to the digest. With cosign's keyless mode, the signature is tied to the CI workflow's OIDC identity — no long-lived private key to leak.

```sh
# In CI, with id-token: write
cosign sign --yes ghcr.io/acme/checkout-api@sha256:4b1e…

# Anywhere, verify who signed it
cosign verify ghcr.io/acme/checkout-api@sha256:4b1e… \
  --certificate-identity-regexp 'https://github.com/acme/checkout-api/.github/workflows/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Verification is only useful if something enforces it. In Kubernetes, a policy engine (Kyverno, Sigstore Policy Controller) can reject unsigned images at admission time. Without enforcement, signing is a badge, not a control.

## Evidence 4: provenance

Provenance records **how** the image was built: which repo, commit, workflow, and builder. BuildKit can emit it as an attestation:

```sh
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  --provenance=mode=max \
  --sbom=generator=syft \
  --push \
  -t ghcr.io/acme/checkout-api:1.8.0 .
```

The result is SLSA-style provenance attached to the digest, which is what lets a verifier distinguish "built by our CI from this commit" from "pushed by someone's laptop".

## Pulling by digest

```yaml
# Kubernetes Deployment
containers:
  - name: api
    image: ghcr.io/acme/checkout-api@sha256:4b1e8c…
```

```sh
# Docker / Compose
docker run ghcr.io/acme/checkout-api@sha256:4b1e8c…
```

If the registry is private, the cluster needs an image pull secret, and the node needs network access to the registry. Both are operational details that belong in module 5.

## The supply chain in one pipeline

```text
commit ──► build ──► scan (fail on fixable HIGH) ──► SBOM
                │
                ├──► sign (keyless, OIDC)
                ├──► provenance (buildx)
                └──► push :version-sha + digest
                                   │
                                   ▼
                         deploy by digest ──► verify signature at admission
```

Each arrow is evidence the next stage can check without trusting a human. That is the same principle as module 1's "chain of evidence", applied to the artifact itself.

## Lab: verify an image end to end

```sh
IMAGE=ghcr.io/acme/checkout-api
TAG=1.8.0-$(git rev-parse --short HEAD)

docker build -t "$IMAGE:$TAG" .
docker push "$IMAGE:$TAG"
DIGEST=$(docker inspect -f '{{index .RepoDigests 0}}' "$IMAGE:$TAG" | cut -d@ -f2)

trivy image --severity HIGH,CRITICAL "$IMAGE@$DIGEST"
syft "$IMAGE@$DIGEST" -o table | head -20
# keyless signing uses the CI workflow's OIDC identity;
# locally, generate a key pair first: cosign generate-key-pair
cosign sign --yes "$IMAGE@$DIGEST"
cosign verify "$IMAGE@$DIGEST" \
  --certificate-identity-regexp 'https://github.com/acme/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com

# Prove the tag can move while the digest cannot
docker pull "$IMAGE@$DIGEST"
```

If your registry does not support immutable tags, enable that setting. It turns an accidental overwrite into a failed push instead of a silent production change.

## Checklist

- [ ] Every deployment references a digest, not a floating tag.
- [ ] Images are scanned in CI, and fixable HIGH/CRITICAL findings fail the build.
- [ ] An SBOM is generated and attached to the image.
- [ ] Images are signed by CI identity, and admission control verifies the signature.
- [ ] Provenance links the image to a commit and workflow.
- [ ] A retention policy exists; old tags are pruned deliberately.
- [ ] The registry is private unless the image is intentionally public.

---

Module 2 is complete: `checkout-api` now has a small, reproducible image, a local stack, and a verifiable supply chain. Module 3 takes that image into a pipeline that builds it once and promotes the digest.
