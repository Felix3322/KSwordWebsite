// Keep the published HTML self-contained. No build step on Cloudflare Pages.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../ksword-website/', import.meta.url));
const origin = 'https://ksword.dev';
const image = origin + '/assets/process-overview.png';
const primary = origin + '/';
const generated = /<!-- seo:start -->[\s\S]*?<!-- seo:end -->\n?/g;
const read = file => fs.readFileSync(path.join(site, file), 'utf8');

function homeGraph(url, description) {
    const org = { '@id': primary + '#organization' };
    const app = { '@id': primary + '#software' };
    const publisher = { ...org, '@type': 'Organization', name: 'KSword', alternateName: 'KSwordDEV',
        url: primary, sameAs: ['https://github.com/KSwordDEV'] };
    const website = { '@type': 'WebSite', '@id': primary + '#website', url: primary,
        name: 'KSword', inLanguage: ['zh-CN', 'en'], publisher: org, about: app };
    const software = { ...app, '@type': 'SoftwareApplication', name: 'KSword', url: primary,
        operatingSystem: 'Windows x64', applicationCategory: 'SecurityApplication', publisher: org,
        description, screenshot: image, softwareHelp: { '@type': 'WebPage', url: url + 'docs/' },
        releaseNotes: url + 'changelog', license: url + 'docs/license' };
    return { '@context': 'https://schema.org', '@graph': [website, publisher, software] };
}

function metadata(route, title, description) {
    const url = origin + route;
    const english = route.startsWith('/en/');
    const zh = route.replace(/^\/en\//, '/');
    const locales = english ? ['en_US', 'zh_CN'] : ['zh_CN', 'en_US'];
    const tags = [
        '<!-- seo:start -->',
        '<link rel="canonical" href="' + url + '"/>',
        '<link rel="alternate" hreflang="zh-CN" href="' + origin + zh + '"/>',
        '<link rel="alternate" hreflang="en" href="' + origin + '/en' + zh + '"/>',
        '<link rel="alternate" hreflang="x-default" href="' + origin + zh + '"/>',
        '<meta property="og:site_name" content="KSword"/>',
        '<meta property="og:type" content="website"/>',
        '<meta property="og:locale" content="' + locales[0] + '"/>',
        '<meta property="og:locale:alternate" content="' + locales[1] + '"/>',
        '<meta property="og:url" content="' + url + '"/>',
        '<meta property="og:title" content="' + title.replaceAll('"', '&quot;') + '"/>',
        '<meta property="og:description" content="' + description + '"/>',
        '<meta property="og:image" content="' + image + '"/>',
        '<meta property="og:image:alt" content="' + (english ? 'KSword process details' : 'KSword 进程详情') + '"/>',
        '<meta name="twitter:card" content="summary_large_image"/>'
    ];
    if (zh === '/') {
        const text = description.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
        const json = JSON.stringify(homeGraph(url, text), null, 2).replaceAll('<', '\\u003c');
        tags.push('<script type="application/ld+json">', json, '</script>');
    }
    return [...tags, '<!-- seo:end -->', ''].join('\n');
}

// Check by default. Use --write after editing a title/description or adding a page.
export function syncSeo(write = false) {
    const pages = new Map();
    const changes = new Map();
    const titles = new Set();
    for (const file of fs.readdirSync(site, { recursive: true }).sort()) {
        if (!file.endsWith('.html')) continue;
        const html = read(file);
        const head = html.split('</head>')[0].replace(generated, '');
        if (file === '404.html' || html.includes('data-redirect-page')) {
            if (!head.includes('content="noindex,follow"')) throw Error('Missing noindex: ' + file);
            continue;
        }
        const route = '/' + file.split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
        const lang = route.startsWith('/en/') ? 'en' : 'zh-CN';
        const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
        const description = head.match(/<meta name="description" content="([^"]+)"/)?.[1];
        if (!title?.includes('KSword') || titles.has(title) || !description || !head.includes('<html lang="' + lang + '">'))
            throw Error('Missing/duplicate title, description or incorrect language: ' + file);
        if (/(?:noindex|rel="canonical"|hreflang=|property="og:")/i.test(head) || pages.has(route))
            throw Error('Conflicting SEO tags or route: ' + file);
        titles.add(title);
        pages.set(route, file);
        const updated = html.replace(generated, '').replace('</head>', () => metadata(route, title, description) + '</head>');
        if (updated !== html) changes.set(file, updated);
    }
    const routes = [...pages.keys()].sort();
    for (const route of routes) {
        const other = route.startsWith('/en/') ? route.slice(3) : '/en' + route;
        if (!pages.has(other)) throw Error('Missing translation: ' + other);
    }
    const sitemap = ['<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...routes.map(route => '  <url><loc>' + origin + route + '</loc></url>'), '</urlset>', ''].join('\n');
    if (!fs.existsSync(path.join(site, 'sitemap.xml')) || read('sitemap.xml') !== sitemap)
        changes.set('sitemap.xml', sitemap);
    if (!read('robots.txt').includes('Sitemap: ' + primary + 'sitemap.xml')) throw Error('Check robots.txt sitemap URL');
    if (write) for (const [file, body] of changes) fs.writeFileSync(path.join(site, file), body);
    else if (changes.size) throw Error('Run node tools/seo.mjs --write to update: ' + [...changes.keys()].join(', '));
    return routes.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    console.log('SEO pages:', syncSeo(process.argv.includes('--write')));
}
