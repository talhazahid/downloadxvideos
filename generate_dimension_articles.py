#!/usr/bin/env python3
"""
Generate dimension/size articles for each platform
"""

import os

PLATFORMS = {
    "tiktok": {
        "name": "TikTok",
        "icon": "fab fa-tiktok",
        "color": "#000000",
        "dimensions": {
            "Video": "1080 x 1920 pixels (9:16 aspect ratio)",
            "Profile Picture": "200 x 200 pixels",
            "Cover Photo": "Not applicable",
            "Story": "Not applicable"
        },
        "video_specs": {
            "Resolution": "1080p (1080 x 1920)",
            "Aspect Ratio": "9:16 (vertical)",
            "File Size": "Max 287.6 MB (iOS), 72 MB (Android)",
            "Length": "Up to 10 minutes",
            "Format": "MP4 or MOV"
        }
    },
    "instagram": {
        "name": "Instagram",
        "icon": "fab fa-instagram",
        "color": "#e4405f",
        "dimensions": {
            "Feed Post (Square)": "1080 x 1080 pixels (1:1)",
            "Feed Post (Portrait)": "1080 x 1350 pixels (4:5)",
            "Feed Post (Landscape)": "1080 x 566 pixels (1.91:1)",
            "Story": "1080 x 1920 pixels (9:16)",
            "Reels": "1080 x 1920 pixels (9:16)",
            "Profile Picture": "320 x 320 pixels",
            "IGTV Cover": "420 x 654 pixels (1:1.55)"
        },
        "video_specs": {
            "Feed Video": "1080 x 1080px (1:1) or 1080 x 1350px (4:5)",
            "Stories Video": "1080 x 1920px (9:16)",
            "Reels Video": "1080 x 1920px (9:16)",
            "Max File Size": "650MB (video), 30MB (thumbnail)",
            "Length": "3-60 seconds (Feed), 90 seconds (Reels)"
        }
    },
    "facebook": {
        "name": "Facebook",
        "icon": "fab fa-facebook",
        "color": "#1877f2",
        "dimensions": {
            "Cover Photo": "851 x 315 pixels",
            "Profile Picture": "170 x 170 pixels",
            "Shared Image": "1200 x 630 pixels",
            "Shared Link": "1200 x 628 pixels",
            "Event Cover": "1920 x 1080 pixels",
            "Story": "1080 x 1920 pixels (9:16)"
        },
        "video_specs": {
            "Feed Video": "1280 x 720px minimum",
            "Story Video": "1080 x 1920px (9:16)",
            "Recommended": "1080 x 1080px (1:1) or 1920 x 1080px (16:9)",
            "Max File Size": "10GB",
            "Length": "1 second to 240 minutes"
        }
    },
    "twitter": {
        "name": "Twitter",
        "icon": "fab fa-twitter",
        "color": "#1da1f2",
        "dimensions": {
            "Header Photo": "1500 x 500 pixels",
            "Profile Picture": "400 x 400 pixels",
            "In-Stream Photo": "1600 x 900 pixels",
            "Shared Image": "1200 x 675 pixels (16:9)",
            "Card Image": "800 x 418 pixels"
        },
        "video_specs": {
            "Aspect Ratio": "1:2.39 to 2.39:1",
            "Recommended": "1280 x 720px (16:9)",
            "Max File Size": "512MB",
            "Length": "2 minutes 20 seconds (140 seconds)",
            "Format": "MP4 or MOV"
        }
    },
    "linkedin": {
        "name": "LinkedIn",
        "icon": "fab fa-linkedin",
        "color": "#0077b5",
        "dimensions": {
            "Cover Photo": "1584 x 396 pixels",
            "Profile Picture": "400 x 400 pixels",
            "Company Logo": "300 x 300 pixels",
            "Shared Image": "1200 x 627 pixels",
            "Company Cover": "1128 x 191 pixels",
            "Hero Image": "1128 x 376 pixels"
        },
        "video_specs": {
            "Aspect Ratio": "1:2.4 to 2.4:1",
            "Recommended": "1920 x 1080px (16:9)",
            "Max File Size": "5GB",
            "Length": "3 seconds to 10 minutes",
            "Format": "MP4"
        }
    },
    "twitch": {
        "name": "Twitch",
        "icon": "fas fa-gamepad",
        "color": "#9146ff",
        "dimensions": {
            "Profile Picture": "256 x 256 pixels",
            "Profile Banner": "1200 x 480 pixels",
            "Video Player Banner": "1920 x 1080 pixels",
            "Offline Screen": "1920 x 1080 pixels",
            "Panel Image": "320 x 600 pixels"
        },
        "video_specs": {
            "Stream Resolution": "1920 x 1080px (1080p)",
            "Aspect Ratio": "16:9",
            "Bitrate": "3000-6000 kbps",
            "Frame Rate": "30-60 FPS",
            "Format": "H.264"
        }
    },
    "bilibili": {
        "name": "Bilibili",
        "icon": "fab fa-bilibili",
        "color": "#00a1d6",
        "dimensions": {
            "Cover Image": "1920 x 1080 pixels",
            "Profile Picture": "200 x 200 pixels",
            "Banner": "1920 x 300 pixels",
            "Thumbnail": "1146 x 717 pixels"
        },
        "video_specs": {
            "Resolution": "1920 x 1080px (1080p)",
            "Aspect Ratio": "16:9",
            "Max File Size": "4GB",
            "Format": "FLV, MP4, AVI",
            "Bitrate": "Up to 6000 kbps"
        }
    },
    "dailymotion": {
        "name": "Dailymotion",
        "icon": "fas fa-play-circle",
        "color": "#0066dc",
        "dimensions": {
            "Thumbnail": "1280 x 720 pixels (16:9)",
            "Channel Banner": "2560 x 1440 pixels",
            "Profile Picture": "200 x 200 pixels"
        },
        "video_specs": {
            "Resolution": "Up to 4K (3840 x 2160px)",
            "Aspect Ratio": "16:9 recommended",
            "Max File Size": "2GB (free), 4GB (premium)",
            "Length": "Up to 60 minutes",
            "Format": "MP4, AVI, MOV"
        }
    }
}

def generate_dimension_article(platform_key, platform_data):
    """Generate HTML article for platform dimensions"""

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
    <title>{platform_data["name"]} Image & Video Sizes 2025 | Dimensions Guide</title>
    <meta name="description" content="Complete guide to {platform_data["name"]} image sizes, video dimensions, and aspect ratios. Get the perfect sizes for posts, profile pictures, covers, and videos.">
    <meta name="keywords" content="{platform_data["name"].lower()} dimensions, {platform_data["name"].lower()} image sizes, {platform_data["name"].lower()} video size, {platform_data["name"].lower()} aspect ratio, social media dimensions">

    <link rel="canonical" href="https://savevideoz.com/articles/{platform_key}-dimensions.html">
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css" rel="stylesheet">
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cdefs%3E%3ClinearGradient id='grad' x1='0%25' y1='0%25' x2='100%25' y2='100%25'%3E%3Cstop offset='0%25' style='stop-color:%23667eea;stop-opacity:1' /%3E%3Cstop offset='100%25' style='stop-color:%23764ba2;stop-opacity:1' /%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='100' height='100' rx='20' fill='url(%23grad)'/%3E%3Cpath d='M30 35 L30 65 L65 50 Z' fill='white'/%3E%3Cpath d='M45 55 L70 70 L70 75 L40 60 Z' fill='white' opacity='0.8'/%3E%3C/svg%3E">

    <style>
        * {{ margin: 0; padding: 0; box-sizing: border-box; }}
        body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #ffffff; min-height: 100vh; line-height: 1.6; color: #333; }}
        nav {{ background: white; padding: 1rem 0; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08); position: sticky; top: 0; z-index: 100; border-bottom: 1px solid #e1e5e9; }}
        .nav-container {{ max-width: 1200px; margin: 0 auto; padding: 0 2rem; display: flex; justify-content: space-between; align-items: center; }}
        .nav-brand {{ font-size: 1.25rem; font-weight: 700; color: #667eea; text-decoration: none; }}
        .nav-links {{ display: flex; gap: 2rem; }}
        .nav-link {{ color: #333; text-decoration: none; font-weight: 500; }}
        .nav-link:hover {{ color: #667eea; }}
        .article-header {{ background: linear-gradient(135deg, {platform_data["color"]} 0%, {platform_data["color"]}dd 100%); padding: 3rem 2rem; text-align: center; color: white; }}
        .article-header h1 {{ font-size: 2.5rem; margin-bottom: 1rem; }}
        .platform-badge {{ display: inline-flex; align-items: center; gap: 0.5rem; background: rgba(255,255,255,0.2); padding: 0.5rem 1rem; border-radius: 20px; font-weight: 600; }}
        .content {{ background: white; max-width: 900px; margin: 0 auto; padding: 3rem 2rem; line-height: 1.8; }}
        .content h2 {{ color: {platform_data["color"]}; font-size: 1.75rem; margin: 2rem 0 1rem; }}
        .content h3 {{ color: #555; font-size: 1.4rem; margin: 1.5rem 0 0.75rem; }}
        .content p {{ margin-bottom: 1.25rem; color: #555; font-size: 1.05rem; }}
        .dimension-table {{ width: 100%; border-collapse: collapse; margin: 2rem 0; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }}
        .dimension-table th {{ background: {platform_data["color"]}; color: white; padding: 1rem; text-align: left; font-weight: 600; }}
        .dimension-table td {{ padding: 1rem; border-bottom: 1px solid #e1e5e9; }}
        .dimension-table tr:hover {{ background: #f8f9fa; }}
        .cta-box {{ background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 2rem; border-radius: 12px; text-align: center; margin: 3rem 0; }}
        .cta-box h3 {{ color: white; margin-bottom: 1rem; }}
        .cta-box p {{ color: white; }}
        .cta-button {{ display: inline-block; background: white; color: #667eea; padding: 1rem 2rem; border-radius: 8px; text-decoration: none; font-weight: 600; margin-top: 1rem; }}
        .highlight-box {{ background: #f8f9ff; border-left: 4px solid {platform_data["color"]}; padding: 1.5rem; margin: 2rem 0; border-radius: 4px; }}
        @media (max-width: 768px) {{
            .article-header h1 {{ font-size: 1.75rem; }}
            .content {{ padding: 2rem 1.5rem; }}
            .dimension-table {{ font-size: 0.9rem; }}
            .dimension-table th, .dimension-table td {{ padding: 0.75rem; }}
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
                <a href="/{platform_key}-downloader.html" class="nav-link">{platform_data["name"]} Downloader</a>
            </div>
        </div>
    </nav>

    <div class="article-header">
        <h1>{platform_data["name"]} Image & Video Dimensions Guide 2025</h1>
        <span class="platform-badge">
            <i class="{platform_data["icon"]}"></i>
            {platform_data["name"]}
        </span>
    </div>

    <div class="content">
        <p>Get the perfect image sizes and video dimensions for {platform_data["name"]} in 2025. This comprehensive guide covers all aspect ratios, recommended sizes, and technical specifications to help you create optimized content.</p>

        <h2>{platform_data["name"]} Image Dimensions</h2>
        <p>Here are the optimal image sizes for {platform_data["name"]} to ensure your content looks professional and displays correctly across all devices.</p>

        <table class="dimension-table">
            <thead>
                <tr>
                    <th>Image Type</th>
                    <th>Recommended Size</th>
                </tr>
            </thead>
            <tbody>
'''

    for img_type, size in platform_data["dimensions"].items():
        html += f'''                <tr>
                    <td><strong>{img_type}</strong></td>
                    <td>{size}</td>
                </tr>
'''

    html += '''            </tbody>
        </table>

        <h2>Video Specifications</h2>
        <p>Follow these video specifications for optimal playback and engagement on {platform_name}.</p>

        <table class="dimension-table">
            <thead>
                <tr>
                    <th>Specification</th>
                    <th>Requirement</th>
                </tr>
            </thead>
            <tbody>
'''.format(platform_name=platform_data["name"])

    for spec_type, spec_value in platform_data["video_specs"].items():
        html += f'''                <tr>
                    <td><strong>{spec_type}</strong></td>
                    <td>{spec_value}</td>
                </tr>
'''

    html += f'''            </tbody>
        </table>

        <h2>Best Practices for {platform_data["name"]} Content</h2>

        <h3>Aspect Ratios Explained</h3>
        <p>Understanding aspect ratios is crucial for creating content that displays properly:</p>
        <ul>
            <li><strong>1:1 (Square)</strong> - Perfect for feed posts, works on all devices</li>
            <li><strong>4:5 (Portrait)</strong> - Maximizes screen real estate on mobile</li>
            <li><strong>9:16 (Vertical)</strong> - Ideal for stories and full-screen mobile content</li>
            <li><strong>16:9 (Landscape)</strong> - Traditional video format, great for desktop viewing</li>
        </ul>

        <h3>Image Quality Tips</h3>
        <ul>
            <li>Always use high-resolution images (at least 1080px wide)</li>
            <li>Save images in RGB color mode, not CMYK</li>
            <li>Use JPEG for photos, PNG for graphics with transparency</li>
            <li>Keep file sizes under 8MB for faster loading</li>
            <li>Compress images without losing quality using tools like TinyPNG</li>
        </ul>

        <h3>Video Optimization</h3>
        <ul>
            <li>Export videos in H.264 codec with AAC audio</li>
            <li>Use 30fps for standard content, 60fps for gaming/sports</li>
            <li>Add captions - 85% of videos are watched without sound</li>
            <li>Create attention-grabbing thumbnails</li>
            <li>Test videos on mobile before publishing</li>
        </ul>

        <div class="highlight-box">
            <h4><i class="fas fa-lightbulb"></i> Pro Tip</h4>
            <p>Always design content for mobile first. Over 70% of {platform_data["name"]} users access the platform primarily on mobile devices. Ensure text is readable and key elements are visible even on smaller screens.</p>
        </div>

        <h2>Common Mistakes to Avoid</h2>
        <ul>
            <li><strong>Wrong aspect ratio:</strong> Images get cropped awkwardly</li>
            <li><strong>Low resolution:</strong> Pixelated, unprofessional appearance</li>
            <li><strong>Oversized files:</strong> Slow loading times, poor user experience</li>
            <li><strong>Incorrect dimensions:</strong> Important content gets cut off</li>
            <li><strong>Poor mobile optimization:</strong> Content doesn't display well on phones</li>
        </ul>

        <h2>Tools for Creating {platform_data["name"]} Content</h2>
        <ul>
            <li><strong>Canva:</strong> Easy-to-use design tool with {platform_data["name"]} templates</li>
            <li><strong>Adobe Spark:</strong> Quick video creation and image editing</li>
            <li><strong>Kapwing:</strong> Online video editor with resize features</li>
            <li><strong>InShot:</strong> Mobile app for video editing and resizing</li>
            <li><strong>Photoshop:</strong> Professional image editing and optimization</li>
        </ul>

        <div class="cta-box">
            <h3><i class="fas fa-download"></i> Download {platform_data["name"]} Videos</h3>
            <p>Save your favorite {platform_data["name"]} content for reference or inspiration</p>
            <a href="/{platform_key}-downloader.html" class="cta-button">Try {platform_data["name"]} Downloader <i class="fas fa-arrow-right"></i></a>
        </div>

        <h2>Frequently Asked Questions</h2>

        <h3>What happens if I upload the wrong size?</h3>
        <p>{platform_data["name"]} will automatically crop or resize your content, which may result in important elements being cut off or image quality degradation. Always use recommended dimensions for best results.</p>

        <h3>Can I use the same image size for all platforms?</h3>
        <p>While some sizes overlap, each platform has specific requirements. For best results, create platform-specific versions of your content optimized for each network's dimensions.</p>

        <h3>Should I prioritize image quality or file size?</h3>
        <p>Balance is key. Use high-quality images but compress them appropriately. Aim for the smallest file size that maintains visual quality to ensure fast loading times.</p>

        <h2>Conclusion</h2>
        <p>Using the correct dimensions for {platform_data["name"]} ensures your content displays professionally and engages your audience effectively. Bookmark this guide and refer to it whenever creating new content for the platform.</p>

        <div class="cta-box">
            <h3>Need More {platform_data["name"]} Resources?</h3>
            <p>Explore our comprehensive {platform_data["name"]} guides</p>
            <a href="/articles/{platform_key}-complete-guide.html" class="cta-button">View Complete Guide</a>
        </div>

        <h2>Related Articles</h2>
        <ul>
            <li><a href="/articles/{platform_key}-complete-guide.html">{platform_data["name"]} Complete Guide</a></li>
            <li><a href="/articles/{platform_key}-download-guide.html">How to Download {platform_data["name"]} Videos</a></li>
            <li><a href="/articles/{platform_key}-for-business.html">Using {platform_data["name"]} for Business</a></li>
            <li><a href="/articles.html">View All Platform Guides</a></li>
        </ul>
    </div>

    <footer style="background: #f8f9fa; padding: 2rem; text-align: center; border-top: 1px solid #e1e5e9;">
        <p style="margin-bottom: 1rem;"><a href="/articles.html" style="color: #667eea; text-decoration: none; margin: 0 1rem;">Platform Guides</a></p>
        <p style="color: #999; font-size: 0.9rem;">&copy; 2025 SaveVideoZ. All rights reserved.</p>
    </footer>
</body>
</html>
'''
    return html

def main():
    """Generate dimension articles for all platforms"""
    output_dir = "articles"
    os.makedirs(output_dir, exist_ok=True)

    count = 0
    for platform_key, platform_data in PLATFORMS.items():
        filename = f"{platform_key}-dimensions.html"
        filepath = os.path.join(output_dir, filename)

        html_content = generate_dimension_article(platform_key, platform_data)

        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(html_content)

        count += 1
        print(f"Generated: {filename}")

    print(f"\nTotal dimension articles generated: {count}")

if __name__ == "__main__":
    main()
