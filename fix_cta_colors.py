#!/usr/bin/env python3
"""
Fix CTA box text colors to white
"""

import os
import re

def fix_cta_colors(content):
    """Update CTA box CSS to ensure h3 and p are white"""

    # Pattern 1: Find .cta-box h3 style and ensure color: white
    pattern1 = r'(\.cta-box h3 \{[^}]*?)(color: white;)?([^}]*?\})'
    if re.search(r'\.cta-box h3 \{', content):
        # Check if color: white already exists
        if not re.search(r'\.cta-box h3 \{[^}]*?color:\s*white;', content):
            # Add color: white if missing
            content = re.sub(
                r'(\.cta-box h3 \{)',
                r'\1 color: white;',
                content
            )

    # Pattern 2: Add .cta-box p style if it doesn't exist
    if '.cta-box p' not in content and '.cta-box' in content:
        # Find the .cta-box style block and add p style after it
        cta_pattern = r'(\.cta-box \{[^}]+\})'
        replacement = r'''\1
        .cta-box h3 { color: white; margin-bottom: 1rem; }
        .cta-box p { color: white; }'''
        content = re.sub(cta_pattern, replacement, content)
    elif '.cta-box p' in content:
        # Ensure existing .cta-box p has color: white
        if not re.search(r'\.cta-box p \{[^}]*?color:\s*white;', content):
            content = re.sub(
                r'(\.cta-box p \{)',
                r'\1 color: white;',
                content
            )

    return content

def process_html_file(filepath):
    """Process a single HTML file"""
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()

        original_content = content

        # Fix CTA colors
        content = fix_cta_colors(content)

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

        print(f"Updated {updated_count} article files")
    else:
        print("No articles directory found")

    print(f"\nTotal files updated: {updated_count}")

if __name__ == "__main__":
    main()
