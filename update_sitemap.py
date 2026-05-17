#!/usr/bin/env python3
"""
Generate updated sitemap.xml with all articles
"""

import os
from datetime import datetime

# Get today's date
today = datetime.now().strftime('%Y-%m-%d')

# Platform and article configurations
PLATFORMS = ['tiktok', 'instagram', 'facebook', 'twitter', 'linkedin', 'twitch', 'bilibili', 'dailymotion']
TOPICS = ['complete-guide', 'content-types', 'algorithm', 'download-guide', 'trends',
          'for-business', 'creator-tips', 'monetization', 'analytics', 'best-practices']

sitemap = '''<?xml version="1.0" encoding="UTF-8"?>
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
'''.format(today=today)

# Add all articles
for platform in PLATFORMS:
    for topic in TOPICS:
        sitemap += f'''    <url>
        <loc>https://savevideoz.com/articles/{platform}-{topic}.html</loc>
        <lastmod>{today}</lastmod>
        <changefreq>monthly</changefreq>
        <priority>0.8</priority>
    </url>
'''

sitemap += '</urlset>\n'

# Write sitemap
with open('sitemap.xml', 'w', encoding='utf-8') as f:
    f.write(sitemap)

print("Sitemap updated successfully!")
print(f"Total URLs: {sitemap.count('<url>')}")
