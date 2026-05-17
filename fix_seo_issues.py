#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fix all SEO issues from Ahrefs audit:
1. Remove 'www.' from canonical URLs to match sitemap
2. Remove 'www.' from og:url to match canonical
3. Remove 'www.' from hreflang tags
4. Check and fix meta descriptions over 160 characters
"""

import os
import re
import sys
from pathlib import Path

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

def fix_html_file(filepath):
    """Fix SEO issues in a single HTML file"""
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    original_content = content
    changes = []

    # Fix 1: Remove www. from canonical URLs
    canonical_pattern = r'<link rel="canonical" href="https://www\.savevideoz\.com/'
    if re.search(canonical_pattern, content):
        content = re.sub(canonical_pattern, '<link rel="canonical" href="https://savevideoz.com/', content)
        changes.append("canonical URL")

    # Fix 2: Remove www. from og:url
    og_url_pattern = r'<meta property="og:url" content="https://www\.savevideoz\.com/'
    if re.search(og_url_pattern, content):
        content = re.sub(og_url_pattern, '<meta property="og:url" content="https://savevideoz.com/', content)
        changes.append("og:url")

    # Fix 3: Remove www. from hreflang tags
    hreflang_pattern = r'<link rel="alternate" hreflang="[^"]*" href="https://www\.savevideoz\.com/'
    if re.search(hreflang_pattern, content):
        content = re.sub(hreflang_pattern, lambda m: m.group(0).replace('https://www.savevideoz.com/', 'https://savevideoz.com/'), content)
        changes.append("hreflang tags")

    # Fix 4: Remove www. from og:site_name (should just be domain)
    og_site_pattern = r'<meta property="og:site_name" content="www\.savevideoz\.com"'
    if re.search(og_site_pattern, content):
        content = re.sub(og_site_pattern, '<meta property="og:site_name" content="savevideoz.com"', content)
        changes.append("og:site_name")

    # Fix 5: Remove www. from og:image URLs
    og_image_pattern = r'<meta property="og:image" content="https://www\.savevideoz\.com/'
    if re.search(og_image_pattern, content):
        content = re.sub(og_image_pattern, '<meta property="og:image" content="https://savevideoz.com/', content)
        changes.append("og:image")

    # Check meta description length
    meta_desc_match = re.search(r'<meta name="description" content="([^"]+)"', content)
    if meta_desc_match:
        desc = meta_desc_match.group(1)
        if len(desc) > 160:
            # Truncate to 157 chars and add "..."
            new_desc = desc[:157] + "..."
            content = content.replace(
                f'<meta name="description" content="{desc}"',
                f'<meta name="description" content="{new_desc}"'
            )
            changes.append(f"meta description ({len(desc)} to {len(new_desc)} chars)")

    # Only write if changes were made
    if content != original_content:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        return True, changes

    return False, []

def main():
    base_dir = Path(__file__).parent

    # Get all HTML files
    html_files = []
    html_files.extend(base_dir.glob('*.html'))
    html_files.extend(base_dir.glob('articles/*.html'))

    print(f"Found {len(html_files)} HTML files to process\n")

    total_fixed = 0

    for filepath in sorted(html_files):
        changed, changes_list = fix_html_file(filepath)
        if changed:
            total_fixed += 1
            rel_path = filepath.relative_to(base_dir)
            print(f"[OK] Fixed {rel_path}")
            for change in changes_list:
                print(f"  - {change}")

    print(f"\n{'='*60}")
    print(f"Summary: Fixed {total_fixed} files")
    print(f"{'='*60}")

if __name__ == "__main__":
    main()
