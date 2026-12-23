import React from 'react';
import Head from '@docusaurus/Head';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {useDoc} from '@docusaurus/plugin-content-docs/client';

const TRACKS = {
  mlops: {name: 'MLOps', description: 'Hands-on MLOps, data pipelines, and the eight-module LLMOps track built on support-agent.'},
  devops: {name: 'DevOps', description: 'The delivery loop, containers, CI/CD, infrastructure as code, Kubernetes, GitOps, observability, reliability, and platform engineering built on checkout-api.'},
  security: {name: 'Security', description: 'Securing AI agents and the delivery pipeline that hands them their credentials.'},
  'ai-tools': {name: 'AI Tools', description: 'A practical guide to terminal-native AI coding agents, local voice dictation, and comparison of AI developer tools.'},
};

const PERSON = {
  '@type': 'Person',
  name: 'Vinay Kagithapu',
  url: 'https://vinaykagithapu.github.io/about/',
  sameAs: [
    'https://github.com/vinaykagithapu',
    'https://linkedin.com/in/vinaykagithapu',
  ],
};

function normalizePath(value) {
  if (!value || typeof value !== 'string') {
    return '';
  }
  let pathname = value.trim();
  try {
    if (/^https?:\/\//i.test(pathname)) {
      pathname = new URL(pathname).pathname;
    }
  } catch {
    // Keep the raw value if it is not a parseable URL.
  }
  pathname = pathname.split(/[?#]/, 1)[0];
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  return pathname;
}

function absoluteUrl(siteConfig, permalink) {
  const base = siteConfig.url.replace(/\/$/, '');
  const path = normalizePath(permalink);
  if (!path || path === '/') {
    return `${base}/`;
  }
  return `${base}${path}/`;
}

function toIsoDate(value) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

function getTrackInfo(pathname) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] !== 'docs') {
    return null;
  }
  const trackKey = parts[1];
  if (!trackKey || !TRACKS[trackKey]) {
    return null;
  }
  const rest = parts.slice(2);
  return {
    key: trackKey,
    ...TRACKS[trackKey],
    urlPath: `/docs/${trackKey}`,
    isOverview: rest.length === 0,
    isCapstone: rest[0] === 'capstone',
    isTrackMap: rest[rest.length - 1] === 'track-map',
  };
}

function collectKeywords(metadata, frontMatter) {
  const keywords = new Set();
  if (Array.isArray(frontMatter?.keywords)) {
    for (const keyword of frontMatter.keywords) {
      if (typeof keyword === 'string' && keyword.trim()) {
        keywords.add(keyword.trim());
      }
    }
  }
  if (Array.isArray(metadata?.tags)) {
    for (const tag of metadata.tags) {
      if (tag && typeof tag.label === 'string' && tag.label.trim()) {
        keywords.add(tag.label.trim());
      }
    }
  }
  return [...keywords];
}

export function buildDocStructuredData({metadata, frontMatter, siteConfig}) {
  if (!metadata?.permalink) {
    return null;
  }
  const pathname = normalizePath(metadata.permalink);
  const url = absoluteUrl(siteConfig, metadata.permalink);
  const title = metadata.title || siteConfig.title;
  const description =
    metadata.description ||
    frontMatter?.description ||
    siteConfig.tagline ||
    title;
  const dateModified = toIsoDate(metadata.lastUpdatedAt);
  const track = getTrackInfo(pathname);
  const keywords = collectKeywords(metadata, frontMatter);
  const base = {
    '@context': 'https://schema.org',
    name: title,
    description,
    url,
    inLanguage: 'en',
    isAccessibleForFree: true,
  };
  if (dateModified) {
    base.dateModified = dateModified;
  }
  if (keywords.length > 0) {
    base.keywords = keywords;
  }

  // Tutorials hub: a collection of the four track courses.
  if (pathname === '/docs') {
    const courses = Object.entries(TRACKS).map(([key, info]) => ({
      '@type': 'Course',
      name: info.name,
      description: info.description,
      url: absoluteUrl(siteConfig, `/docs/${key}`),
      provider: PERSON,
    }));
    return {
      ...base,
      '@type': 'CollectionPage',
      mainEntity: {
        '@type': 'ItemList',
        name: 'Tutorial tracks',
        numberOfItems: courses.length,
        itemListElement: courses.map((course, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          item: course,
        })),
      },
    };
  }

  // Track overview pages are courses.
  if (track?.isOverview) {
    const courseUrl = absoluteUrl(siteConfig, track.urlPath);
    return {
      ...base,
      '@type': 'Course',
      '@id': `${courseUrl}#course`,
      provider: PERSON,
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: 'online',
      },
    };
  }

  // Everything else is a learning resource inside its track.
  let learningResourceType = 'Tutorial';
  if (track?.isCapstone) {
    learningResourceType = 'Project';
  } else if (track?.isTrackMap) {
    learningResourceType = 'Syllabus';
  }
  const structuredData = {
    ...base,
    '@type': 'LearningResource',
    learningResourceType,
    author: PERSON,
    publisher: PERSON,
  };
  if (track) {
    const courseUrl = absoluteUrl(siteConfig, track.urlPath);
    structuredData.isPartOf = {
      '@type': 'Course',
      '@id': `${courseUrl}#course`,
      name: track.name,
      url: courseUrl,
      provider: PERSON,
    };
  }
  return structuredData;
}

export function DocStructuredData() {
  const {metadata, frontMatter} = useDoc();
  const {siteConfig} = useDocusaurusContext();
  const data = buildDocStructuredData({metadata, frontMatter, siteConfig});
  if (!data) {
    return null;
  }
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <Head>
      <script type="application/ld+json">{json}</script>
    </Head>
  );
}
