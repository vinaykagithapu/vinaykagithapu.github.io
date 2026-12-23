// @ts-check
// `@type` JSDoc annotations allow editor autocompletion and type checking
// (when paired with `@ts-check`).
// There are various equivalent ways to declare your Docusaurus config.
// See: https://docusaurus.io/docs/api/docusaurus-config

import {themes as prismThemes} from 'prism-react-renderer';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

/** @type {import('@docusaurus/types').Config} */
const config = {
  // Enable Mermaid diagrams
  markdown: {
    mermaid: true,
  },
  themes: [
    '@docusaurus/theme-mermaid',
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        language: ['en'],
        indexDocs: true,
        indexBlog: true,
        indexPages: true,
        docsRouteBasePath: ['/docs'],
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
        searchResultLimits: 8,
        searchResultContextMaxLength: 60,
        searchBarShortcut: true,
        searchBarShortcutHint: true,
      },
    ],
  ],
  title: 'Vinay Kagithapu',
  tagline: 'AI Infrastructure & Platform Engineer | LLM Systems | Kubernetes | DevSecOps',
  favicon: 'img/favicon.svg',

  // Tell agents/LLMs where the curated markdown overview of this site lives.
  // Spec: https://llmstxt.org — every page is covered by /llms.txt.
  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'describedby',
        type: 'text/plain',
        href: '/llms.txt',
      },
    },
  ],

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  // Explicit list instead of `v4: true`: since 3.10 that shorthand also turns
  // on fasterByDefault (requires @docusaurus/faster), siteStorageNamespacing,
  // and mdx1CompatDisabledByDefault — behavior changes taken separately.
  // These two are exactly what `v4: true` enabled on 3.9.
  future: {
    v4: {
      removeLegacyPostBuildHeadAttribute: true,
      useCssCascadeLayers: true,
    },
  },

  // Set the production url of your site here
  url: 'https://vinaykagithapu.github.io',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'vinaykagithapu', // Usually your GitHub org/user name.
  projectName: 'vinaykagithapu.github.io', // Usually your repo name.
  deploymentBranch: 'gh-pages',
  trailingSlash: true,

  onBrokenLinks: 'throw',

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  plugins: [
    [
      '@docusaurus/plugin-client-redirects',
      {
        redirects: [
          { from: '/docs/intro', to: '/docs/' },
          { from: '/docs/devops/getting-started', to: '/docs/devops/' },
          { from: '/docs/category/devops', to: '/docs/devops/' },
          { from: '/docs/category/mlops', to: '/docs/mlops/' },
          { from: '/docs/security/getting-started', to: '/docs/security/' },
          { from: '/docs/category/security', to: '/docs/security/' },
          { from: '/docs/devsecops/getting-started', to: '/docs/security/pipeline-security' },
          { from: '/docs/category/devsecops', to: '/docs/security/pipeline-security' },
          { from: '/docs/capstone', to: '/docs/mlops/capstone/support-agent/' },
          { from: '/docs/capstone/stage-1-run-it', to: '/docs/mlops/capstone/support-agent/stage-1-run-it/' },
          { from: '/docs/capstone/stage-2-ground-it', to: '/docs/mlops/capstone/support-agent/stage-2-ground-it/' },
          { from: '/docs/capstone/stage-3-safe-actions', to: '/docs/mlops/capstone/support-agent/stage-3-safe-actions/' },
          { from: '/docs/capstone/stage-4-observe-it', to: '/docs/mlops/capstone/support-agent/stage-4-observe-it/' },
          { from: '/docs/capstone/stage-5-harden-it', to: '/docs/mlops/capstone/support-agent/stage-5-harden-it/' },
          { from: '/docs/capstone/stage-6-scale-it', to: '/docs/mlops/capstone/support-agent/stage-6-scale-it/' },
          { from: '/docs/capstone/stage-7-ship-it', to: '/docs/mlops/capstone/support-agent/stage-7-ship-it/' },
          { from: '/docs/capstone/scenarios', to: '/docs/mlops/capstone/support-agent/scenarios/' },
          { from: '/docs/capstone/environment', to: '/docs/mlops/capstone/support-agent/environment/' },
          { from: '/docs/capstone/support-agent', to: '/docs/mlops/capstone/support-agent/' },
          { from: '/docs/capstone/checkout-api', to: '/docs/devops/capstone/checkout-api/' },
          { from: '/docs/category/capstones', to: '/docs/mlops/capstone/' },
        ],
      },
    ],
  ],

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: './sidebars.js',
          // Show git-derived "Last updated" timestamps in the doc footer.
          // CI checks out full history (fetch-depth: 0) so the metadata exists.
          showLastUpdateTime: true,
          editUrl:
            'https://github.com/vinaykagithapu/vinaykagithapu.github.io/tree/main/',
        },
        blog: {
          showReadingTime: true,
          blogTitle: 'Blog — AI Infrastructure, Cloud Native & DevSecOps',
          blogDescription:
            'Articles by Vinay Kagithapu on LLM infrastructure, Kubernetes, MLOps, DevSecOps, the CNCF ecosystem, and practical AI agents.',
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
          },
          editUrl:
            'https://github.com/vinaykagithapu/vinaykagithapu.github.io/tree/main/',
          // Useful options to enforce blogging best practices
          onInlineTags: 'warn',
          onInlineAuthors: 'warn',
          onUntruncatedBlogPosts: 'warn',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      image: 'img/social-card.png',
      colorMode: {
        defaultMode: 'dark',
        disableSwitch: false,
        respectPrefersColorScheme: false,
      },
      navbar: {
        title: 'Vinay Kagithapu',
        logo: {
          alt: 'Vinay Kagithapu Logo',
          src: 'img/logo.svg',
          width: 32,
          height: 32,
        },
        items: [
          { to: '/about', label: 'About', position: 'left' },
          { to: '/projects', label: 'Projects', position: 'left' },
          { to: '/blog', label: 'Blog', position: 'left' },
          {
            type: 'docSidebar',
            sidebarId: 'tutorialSidebar',
            position: 'left',
            label: 'Tutorials',
          },
          {
            href: 'https://github.com/vinaykagithapu',
            label: 'GitHub',
            position: 'right',
          },
          {
            href: 'https://linkedin.com/in/vinaykagithapu',
            label: 'LinkedIn',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Navigation',
            items: [
              {
                label: 'About',
                to: '/about',
              },
              {
                label: 'Projects',
                to: '/projects',
              },
              {
                label: 'Blog',
                to: '/blog',
              },
            ],
          },
          {
            title: 'Connect',
            items: [
              {
                label: 'GitHub',
                href: 'https://github.com/vinaykagithapu',
              },
              {
                label: 'LinkedIn',
                href: 'https://linkedin.com/in/vinaykagithapu',
              },
            ],
          },
          {
            title: 'Resources',
            items: [
              {
                label: 'Tutorials',
                to: '/docs/',
              },
              {
                label: 'RSS Feed',
                href: 'https://vinaykagithapu.github.io/blog/rss.xml',
              },
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} Vinay Kagithapu.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
      mermaid: {
        theme: { light: 'neutral', dark: 'dark' },
      },
    }),
};

export default config;
