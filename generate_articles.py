#!/usr/bin/env python3
"""
Article Generator for SaveVideoz
Generates SEO-optimized articles for all supported platforms
"""

import os
import json

# Platform configurations
PLATFORMS = {
    "tiktok": {
        "name": "TikTok",
        "icon": "fab fa-tiktok",
        "color": "#000000",
        "downloader_url": "/tiktok-downloader.html",
        "description": "world's leading short-form video platform with over 1.5 billion users",
        "features": ["For You Page algorithm", "Duets and Stitches", "Extensive music library", "AR effects and filters", "Creator Fund monetization"]
    },
    "instagram": {
        "name": "Instagram",
        "icon": "fab fa-instagram",
        "color": "#e4405f",
        "downloader_url": "/instagram-downloader.html",
        "description": "visual content powerhouse with Reels, Stories, and IGTV features",
        "features": ["Instagram Reels", "Stories and Highlights", "IGTV for long-form content", "Shopping features", "Business analytics"]
    },
    "facebook": {
        "name": "Facebook",
        "icon": "fab fa-facebook",
        "color": "#1877f2",
        "downloader_url": "/facebook-downloader.html",
        "description": "world's largest social network with comprehensive video features",
        "features": ["Facebook Watch", "Live streaming", "Groups and Communities", "Marketplace integration", "Meta Business Suite"]
    },
    "twitter": {
        "name": "Twitter",
        "icon": "fab fa-twitter",
        "color": "#1da1f2",
        "downloader_url": "/twitter-downloader.html",
        "description": "real-time social network for news, discussions, and short-form content",
        "features": ["Tweet threads", "Twitter Spaces audio", "Fleets (Stories)", "Twitter Blue subscription", "Community notes"]
    },
    "linkedin": {
        "name": "LinkedIn",
        "icon": "fab fa-linkedin",
        "color": "#0077b5",
        "downloader_url": "/linkedin-downloader.html",
        "description": "professional networking platform for business and career development",
        "features": ["Professional networking", "LinkedIn Learning", "Job search tools", "Company pages", "Creator mode"]
    },
    "twitch": {
        "name": "Twitch",
        "icon": "fas fa-gamepad",
        "color": "#9146ff",
        "downloader_url": "/twitch-downloader.html",
        "description": "live streaming platform primarily for gaming and entertainment",
        "features": ["Live streaming", "Clip creation", "Channel subscriptions", "Bits and donations", "Affiliate and Partner programs"]
    },
    "bilibili": {
        "name": "Bilibili",
        "icon": "fab fa-bilibili",
        "color": "#00a1d6",
        "downloader_url": "/bilibili-downloader.html",
        "description": "Chinese video platform known for anime, gaming, and danmaku comments",
        "features": ["Danmaku comments", "Anime library", "Gaming content", "Virtual idols (VTubers)", "Live streaming"]
    },
    "dailymotion": {
        "name": "Dailymotion",
        "icon": "fas fa-play-circle",
        "color": "#0066dc",
        "downloader_url": "/dailymotion-downloader.html",
        "description": "global video platform offering diverse content and monetization",
        "features": ["Partner program", "Video monetization", "HD quality streaming", "Content categories", "Global reach"]
    }
}

# Article topics for each platform
ARTICLE_TOPICS = {
    "complete-guide": {
        "title": "Complete Guide to {platform} Platform 2025",
        "description": "Everything you need to know about {platform} - {platform_desc}. Learn about features, content types, and how to download {platform} videos."
    },
    "content-types": {
        "title": "Understanding {platform} Content Types",
        "description": "Explore the different types of content on {platform}, from trending formats to niche categories that drive engagement."
    },
    "algorithm": {
        "title": "How {platform} Algorithm Works",
        "description": "Deep dive into {platform}'s algorithm, ranking factors, and strategies to maximize your content's reach and visibility."
    },
    "download-guide": {
        "title": "How to Download {platform} Videos",
        "description": "Step-by-step guide to downloading {platform} videos in HD quality. Save your favorite content easily and legally."
    },
    "trends": {
        "title": "Latest {platform} Trends 2025",
        "description": "Stay updated with the latest trends, features, and viral content formats on {platform} in 2025."
    },
    "for-business": {
        "title": "Using {platform} for Business",
        "description": "Comprehensive guide to leveraging {platform} for business growth, marketing, and customer engagement."
    },
    "creator-tips": {
        "title": "{platform} Creator Success Tips",
        "description": "Expert tips and strategies for content creators to grow their audience and succeed on {platform}."
    },
    "monetization": {
        "title": "{platform} Monetization Guide 2025",
        "description": "Learn how to earn money on {platform} through various monetization methods and creator programs."
    },
    "analytics": {
        "title": "Understanding {platform} Analytics",
        "description": "Master {platform} analytics and insights to track performance and make data-driven content decisions."
    },
    "best-practices": {
        "title": "{platform} Best Practices and Tips",
        "description": "Essential best practices for maximizing engagement, growth, and success on {platform}."
    }
}

def generate_html_template(platform_key, topic_key, platform_data, topic_data):
    """Generate HTML article template"""
    platform_name = platform_data["name"]
    title = topic_data["title"].format(platform=platform_name, platform_desc=platform_data["description"])
    description = topic_data["description"].format(platform=platform_name, platform_desc=platform_data["description"])

    html = f'''<!DOCTYPE html>
<html lang="en">
<head>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-PYVFF0EYN3"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){{dataLayer.push(arguments);}}
      gtag('js', new Date());
      gtag('config', 'G-PYVFF0EYN3');
    </script>

    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="google-adsense-account" content="ca-pub-1039785764922996">
    <title>{title} | SaveVideoz</title>
    <meta name="description" content="{description}">
    <meta name="keywords" content="{platform_name.lower()}, {platform_name.lower()} guide, {platform_name.lower()} {topic_key.replace('-', ' ')}, social media, video downloader">

    <link rel="canonical" href="https://savevideoz.com/articles/{platform_key}-{topic_key}.html">
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css" rel="stylesheet">
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cdefs%3E%3ClinearGradient id='grad' x1='0%25' y1='0%25' x2='100%25' y2='100%25'%3E%3Cstop offset='0%25' style='stop-color:%23667eea;stop-opacity:1' /%3E%3Cstop offset='100%25' style='stop-color:%23764ba2;stop-opacity:1' /%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='100' height='100' rx='20' fill='url(%23grad)'/%3E%3Cpath d='M30 35 L30 65 L65 50 Z' fill='white'/%3E%3Cpath d='M45 55 L70 70 L70 75 L40 60 Z' fill='white' opacity='0.8'/%3E%3C/svg%3E">

    <style>
        * {{ margin: 0; padding: 0; box-sizing: border-box; }}
        body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); min-height: 100vh; line-height: 1.6; color: #333; }}
        nav {{ background: white; padding: 1rem 0; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08); position: sticky; top: 0; z-index: 100; }}
        .nav-container {{ max-width: 1200px; margin: 0 auto; padding: 0 2rem; display: flex; justify-content: space-between; align-items: center; }}
        .nav-brand {{ font-size: 1.25rem; font-weight: 700; color: #667eea; text-decoration: none; }}
        .nav-links {{ display: flex; gap: 2rem; }}
        .nav-link {{ color: #333; text-decoration: none; font-weight: 500; }}
        .nav-link:hover {{ color: #667eea; }}
        .article-header {{ background: white; padding: 3rem 2rem; text-align: center; }}
        .article-header h1 {{ font-size: 2.5rem; color: #333; margin-bottom: 1rem; }}
        .platform-badge {{ display: inline-flex; align-items: center; gap: 0.5rem; background: {platform_data["color"]}; color: white; padding: 0.5rem 1rem; border-radius: 20px; font-weight: 600; }}
        .content {{ background: white; max-width: 900px; margin: 0 auto; padding: 3rem 2rem; line-height: 1.8; }}
        .content h2 {{ color: {platform_data["color"]}; font-size: 1.75rem; margin: 2rem 0 1rem; }}
        .content h3 {{ color: #764ba2; font-size: 1.4rem; margin: 1.5rem 0 0.75rem; }}
        .content p {{ margin-bottom: 1.25rem; color: #555; font-size: 1.05rem; }}
        .content ul, .content ol {{ margin: 1rem 0 1rem 2rem; }}
        .content li {{ margin-bottom: 0.5rem; }}
        .cta-box {{ background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 2rem; border-radius: 12px; text-align: center; margin: 3rem 0; }}
        .cta-button {{ display: inline-block; background: white; color: #667eea; padding: 1rem 2rem; border-radius: 8px; text-decoration: none; font-weight: 600; margin-top: 1rem; }}
        @media (max-width: 768px) {{
            .article-header h1 {{ font-size: 1.75rem; }}
            .content {{ padding: 2rem 1.5rem; }}
        }}
    </style>
</head>
<body>
    <nav>
        <div class="nav-container">
            <a href="/index.html" class="nav-brand">SaveVideoz</a>
            <div class="nav-links">
                <a href="/index.html" class="nav-link">Home</a>
                <a href="/articles.html" class="nav-link">Articles</a>
                <a href="{platform_data["downloader_url"]}" class="nav-link">{platform_name} Downloader</a>
            </div>
        </div>
    </nav>

    <div class="article-header">
        <h1>{title}</h1>
        <span class="platform-badge">
            <i class="{platform_data["icon"]}"></i>
            {platform_name}
        </span>
    </div>

    <div class="content">
        <p><strong>{platform_name}</strong> is the {platform_data["description"]}. This comprehensive guide will help you understand and master {platform_name} in 2025.</p>

        <h2>What is {platform_name}?</h2>
        <p>{platform_name} has become one of the most influential social media platforms, offering unique features and opportunities for both users and content creators. With millions of active users worldwide, {platform_name} continues to shape how we consume and create digital content.</p>

        <h2>Key Features of {platform_name}</h2>
        <ul>
            {"".join([f"<li><strong>{feature}</strong></li>" for feature in platform_data["features"]])}
        </ul>

        <h2>Content Types on {platform_name}</h2>
        <p>{platform_name} supports various content formats designed to engage different audiences. From short-form videos to long-form content, the platform offers versatile options for creators and businesses.</p>

        <h3>Popular Content Categories</h3>
        <ul>
            <li>Entertainment and viral content</li>
            <li>Educational and how-to videos</li>
            <li>Brand marketing and advertisements</li>
            <li>User-generated content and communities</li>
            <li>Live streaming and real-time engagement</li>
        </ul>

        <h2>How to Succeed on {platform_name}</h2>
        <p>Success on {platform_name} requires understanding the platform's algorithm, creating engaging content, and building a loyal audience. Here are essential tips:</p>

        <h3>Content Strategy</h3>
        <ul>
            <li>Post consistently to maintain audience engagement</li>
            <li>Use trending topics and hashtags</li>
            <li>Create high-quality, original content</li>
            <li>Engage with your community through comments</li>
            <li>Analyze performance metrics regularly</li>
        </ul>

        <h3>Best Practices</h3>
        <ul>
            <li>Optimize content for mobile viewing</li>
            <li>Use compelling thumbnails and titles</li>
            <li>Collaborate with other creators</li>
            <li>Stay updated with platform changes</li>
            <li>Maintain authentic connections with audience</li>
        </ul>

        <div class="cta-box">
            <h3><i class="fas fa-download"></i> Download {platform_name} Videos</h3>
            <p>Save your favorite {platform_name} content with our free video downloader. Fast, easy, and high-quality downloads.</p>
            <a href="{platform_data["downloader_url"]}" class="cta-button">Download {platform_name} Videos <i class="fas fa-arrow-right"></i></a>
        </div>

        <h2>Monetization Opportunities</h2>
        <p>Creators can monetize their {platform_name} presence through various methods:</p>
        <ul>
            <li>Platform-native monetization programs</li>
            <li>Brand partnerships and sponsorships</li>
            <li>Affiliate marketing</li>
            <li>Merchandise and product sales</li>
            <li>Premium content and subscriptions</li>
        </ul>

        <h2>Analytics and Growth</h2>
        <p>Understanding {platform_name} analytics is crucial for growth. Track key metrics such as:</p>
        <ul>
            <li>View counts and watch time</li>
            <li>Engagement rates (likes, comments, shares)</li>
            <li>Audience demographics</li>
            <li>Content performance trends</li>
            <li>Follower growth rate</li>
        </ul>

        <h2>How to Download {platform_name} Content</h2>
        <p>Downloading {platform_name} videos is simple with SaveVideoz:</p>
        <ol>
            <li>Copy the video link from {platform_name}</li>
            <li>Visit SaveVideoz {platform_name} Downloader</li>
            <li>Paste the link and click "Fetch Video"</li>
            <li>Select your preferred quality</li>
            <li>Click download and save to your device</li>
        </ol>

        <h2>Privacy and Safety</h2>
        <p>{platform_name} offers various privacy controls to protect users:</p>
        <ul>
            <li>Account privacy settings</li>
            <li>Content visibility controls</li>
            <li>Blocking and reporting tools</li>
            <li>Two-factor authentication</li>
            <li>Data download and deletion options</li>
        </ul>

        <h2>Future of {platform_name}</h2>
        <p>As we move through 2025, {platform_name} continues to innovate with new features and improvements. Stay updated with the latest changes to maximize your platform experience.</p>

        <h2>Conclusion</h2>
        <p>{platform_name} remains a powerful platform for content creation, business marketing, and community building. Whether you're a casual user or professional creator, understanding {platform_name}'s features and best practices will help you succeed.</p>

        <div class="cta-box">
            <h3>Start Downloading {platform_name} Content Today</h3>
            <p>Save videos easily with our free {platform_name} downloader tool.</p>
            <a href="{platform_data["downloader_url"]}" class="cta-button">Try {platform_name} Downloader <i class="fas fa-download"></i></a>
        </div>

        <h2>Related Articles</h2>
        <ul>
            <li><a href="/articles.html">View All Platform Guides</a></li>
            <li><a href="/index.html">Back to Home</a></li>
        </ul>
    </div>

    <footer style="background: #f8f9fa; padding: 2rem; text-align: center;">
        <p style="color: #999; font-size: 0.9rem;">&copy; 2025 SaveVideoZ. All rights reserved.</p>
    </footer>
</body>
</html>
'''
    return html

def main():
    """Generate all articles"""
    output_dir = "articles"
    os.makedirs(output_dir, exist_ok=True)

    count = 0
    for platform_key, platform_data in PLATFORMS.items():
        for topic_key, topic_data in ARTICLE_TOPICS.items():
            filename = f"{platform_key}-{topic_key}.html"
            filepath = os.path.join(output_dir, filename)

            # Skip if already exists
            if os.path.exists(filepath):
                print(f"Skipping {filename} (already exists)")
                continue

            html_content = generate_html_template(platform_key, topic_key, platform_data, topic_data)

            with open(filepath, 'w', encoding='utf-8') as f:
                f.write(html_content)

            count += 1
            print(f"Generated: {filename}")

    print(f"\nTotal articles generated: {count}")

if __name__ == "__main__":
    main()
