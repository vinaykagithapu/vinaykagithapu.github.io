import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import HomepageFeatures from '@site/src/components/HomepageFeatures';

import Heading from '@theme/Heading';
import styles from './index.module.css';

const TechChips = [
  'Kubernetes',
  'vLLM',
  'Terraform',
  'Prometheus',
  'Grafana',
  'GitOps',
];

function StatusChip() {
  return (
    <span className={styles.statusChip}>
      <span className={styles.statusDot} aria-hidden="true" />
      <code>Senior Engineer @ stealth AI startup</code>
    </span>
  );
}

function TechRow() {
  return (
    <div className={styles.techRow} aria-label="Core technologies">
      {TechChips.map((tech) => (
        <span key={tech} className={styles.techChip}>
          {tech}
        </span>
      ))}
    </div>
  );
}

function HeroTagline() {
  const {siteConfig} = useDocusaurusContext();
  const segments = siteConfig.tagline
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <p className={styles.heroSubtitle}>
      {segments.map((segment, i) => (
        <span key={segment} className={styles.subtitleSegment}>
          {i > 0 && (
            <span className={styles.subtitleDot} aria-hidden="true">
              •
            </span>
          )}
          {segment}
        </span>
      ))}
    </p>
  );
}

function HomepageHeader() {
  return (
    <header className={styles.heroBanner}>
      <div className={styles.heroMesh} aria-hidden="true" />
      <div className="container">
        <div className={styles.heroContent}>
          <div className={styles.profileSection}>
            <div className={styles.profileImageWrapper}>
              <img
                src="/img/profile.webp"
                alt="Vinay Kagithapu"
                className={styles.profileImage}
                width={500}
                height={500}
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
            </div>
          </div>
          <div className={styles.textSection}>
            <StatusChip />
            <Heading as="h1" className={styles.heroTitle}>
              Vinay <span className="site-gradient-text">Kagithapu</span>
            </Heading>
            <HeroTagline />
            <TechRow />
            <div className={styles.buttons}>
              <Link className="button button--primary button--lg" to="/projects">
                View Projects
              </Link>
              <Link className="button button--secondary button--lg" to="/about">
                About Me
              </Link>
              <Link className="button button--secondary button--lg" to="/docs/">
                Tutorials
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  return (
    <Layout
      title="Home"
      description="Vinay Kagithapu - AI Infrastructure & Platform Engineer. Building, securing and scaling AI/LLM platforms with Kubernetes and DevSecOps">
      <HomepageHeader />
      <main>
        <HomepageFeatures />
      </main>
    </Layout>
  );
}
