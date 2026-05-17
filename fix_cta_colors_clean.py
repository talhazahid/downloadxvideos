#!/usr/bin/env python3
"""
Clean fix for CTA box text colors
"""

import os
import re

def fix_cta_colors_clean(content):
    """Update CTA box CSS properly"""

    # Remove any duplicate cta-box styles
    # First, find all cta-box h3 styles and remove them
    content = re.sub(r'\s*\.cta-box h3 \{[^}]*\}\n?', '', content)

    # Remove any cta-box p styles
    content = re.sub(r'\s*\.cta-box p \{[^}]*\}\n?', '', content)

    # Now add the proper styles after .cta-box definition
    cta_box_pattern = r'(\.cta-box \{[^}]+\})'

    replacement = r'''\1
        .cta-box h3 {
            color: white;
            margin-bottom: 1rem;
        }
        .cta-box p {
            color: white;
        }'''

    content = re.sub(cta_box_pattern, replacement, content)

    return content

def process_html_file(filepath):
    """Process a single HTML file"""
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()

        original_content = content

        # Fix CTA colors
        content = fix_cta_colors_clean(content)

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

        print(f"Cleaned and updated {updated_count} article files")
    else:
        print("No articles directory found")

    print(f"\nTotal files updated: {updated_count}")

if __name__ == "__main__":
    main()
