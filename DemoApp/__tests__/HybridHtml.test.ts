import fs from 'node:fs';
import path from 'node:path';

describe('Part C — Hybrid / WebView video-detail.optimized.html verification', () => {
  const htmlPath = path.resolve(
    __dirname,
    '../../hybrid/video-detail.optimized.html',
  );
  const html = fs.readFileSync(htmlPath, 'utf8');

  test('includes HTML5 doctype, charset, and mobile viewport meta', () => {
    expect(html).toMatch(/<!DOCTYPE html>/i);
    expect(html).toMatch(/<meta charset="utf-8"\s*\/?>/i);
    expect(html).toMatch(
      /<meta[\s\S]*name="viewport"[\s\S]*width=device-width/i,
    );
  });

  test('adds preconnect and dns-prefetch resource hints for external CDN and media origins', () => {
    expect(html).toMatch(
      /<link[^>]*rel="preconnect"[^>]*href="https:\/\/cdn\.example\.com"/i,
    );
    expect(html).toMatch(
      /<link[^>]*rel="dns-prefetch"[^>]*href="https:\/\/cdn\.example\.com"/i,
    );
    expect(html).toMatch(
      /<link[^>]*rel="preconnect"[^>]*href="https:\/\/media\.example\.com"/i,
    );
    expect(html).toMatch(
      /<link[^>]*rel="dns-prefetch"[^>]*href="https:\/\/media\.example\.com"/i,
    );
  });

  test('preloads and prioritizes the above-the-fold cover image without CLS', () => {
    expect(html).toMatch(
      /<link[^>]*rel="preload"[^>]*as="image"[^>]*href="https:\/\/cdn\.example\.com\/covers\/video-1\.jpg"[^>]*fetchpriority="high"/i,
    );
    expect(html).toMatch(
      /<img[\s\S]*width="720"[\s\S]*height="1280"[\s\S]*fetchpriority="high"/i,
    );
  });

  test('configures <video> with poster, playsinline, controls, and preload="metadata" (not auto)', () => {
    expect(html).toMatch(
      /<video[\s\S]*poster="https:\/\/cdn\.example\.com\/covers\/video-1\.jpg"/i,
    );
    expect(html).toMatch(/<video[\s\S]*preload="metadata"/i);
    expect(html).toMatch(/<video[\s\S]*playsinline/i);
    expect(html).toMatch(/<video[\s\S]*controls/i);
    expect(html).not.toMatch(/preload="auto"/i);
  });
});
