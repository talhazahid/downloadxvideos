#!/usr/bin/env python3
"""
Restore gradient background to .cta-box while keeping body white
"""

import os
import re

def fix_cta_box_background(content):
    """Restore purple gradient to .cta-box"""

    # Find .cta-box definition and restore gradient background
    # Pattern: .cta-box { ... background: #ffffff; ... }
    cta_pattern = r'(\.cta-box \{[^}]*?)(background:\s*#ffffff;)([^}]*?\})'

    replacement = r'\1background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);\3'

    content = re.sub(cta_pattern, replacement, content)

    return content

def process_html_file(filepath):
    """Process a single HTML file"""
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()

        original_content = content

        # Fix CTA box background
        content = fix_cta_box_background(content)

        # Only write if changes were made
        if content != original_content:
            with open(filepath, 'w', encoding='utf-8') as f:
                f.write(content)
            return True

    except Exception as e:
        print(f"Error processing {filepath}: {e}")

    return False

def main():
    """Update all article files"""
    updated_count = 0

    # Process all article files
    if os.path.exists('articles'):
        article_files = [f for f in os.listdir('articles') if f.endswith('.html')]
        for filename in article_files:
            filepath = os.path.join('articles', filename)
            if process_html_file(filepath):
                updated_count += 1

        print(f"Restored CTA box gradients in {updated_count} article files")
    else:
        print("No articles directory found")

    print(f"\nTotal files updated: {updated_count}")

if __name__ == "__main__":
    main()
