#!/usr/bin/env python3
"""
Generate complete sitemap.xml with all pages and articles
"""

import os
from datetime import datetime

# Get today's date
today = datetime.now().strftime('%Y-%m-%d')

# Get all article files
article_files = []
if os.path.exists('articles'):
    article_files = sorted([f.replace('.html', '') for f in os.listdir('articles') if f.endswith('.html')])

sitemap = f'''<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url>
        <loc>https://savevideoz.com/</loc>
        <lastmod>{today}</lastmod>
        <changefreq>daily</changefreq>
        <priority>1.0</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/articles.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/about.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>monthly</changefreq>
        <priority>0.7</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/contact.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>monthly</changefreq>
        <priority>0.7</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/privacy.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>monthly</changefreq>
        <priority>0.6</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/terms.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>monthly</changefreq>
        <priority>0.6</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/facebook-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/instagram-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/tiktok-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/twitter-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/linkedin-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/bilibili-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/dailymotion-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://savevideoz.com/twitch-downloader.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.9</priority>
    </url>
'''

# Add all articles
for article in article_files:
    sitemap += f'''    <url>
        <loc>https://savevideoz.com/articles/{article}.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>monthly</changefreq>
        <priority>0.8</priority>
    </url>
'''

sitemap += '</urlset>\n'

# Write sitemap
with open('sitemap.xml', 'w', encoding='utf-8') as f:
    f.write(sitemap)

print(f"Sitemap updated successfully!")
print(f"Total URLs: {sitemap.count('<url>')}")
print(f"Main pages: 14")
print(f"Articles: {len(article_files)}")
