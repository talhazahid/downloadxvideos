import os
import re

# List of HTML files to update (excluding reddit-downloader.html and index.html/home.html which are already fixed)
html_files = [
    'youtube-downloader.html',
    'facebook-downloader.html',
    'instagram-downloader.html',
    'tiktok-downloader.html',
    'linkedin-downloader.html'
]

for filename in html_files:
    filepath = os.path.join(os.path.dirname(__file__), filename)

    if not os.path.exists(filepath):
        print(f"File not found: {filename}")
        continue

    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    original_content = content

    # Remove Reddit nav link - match the exact line with proper spacing
    content = re.sub(
        r'\s*<a href="/reddit-downloader\.html" class="nav-link"><i class="fab fa-reddit"></i> Reddit</a>\s*\n',
        '',
        content
    )

    if content != original_content:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"✓ Updated {filename}")
    else:
        print(f"✗ No changes needed for {filename}")

print("\n✅ Navigation update complete!")
