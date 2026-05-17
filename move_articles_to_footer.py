#!/usr/bin/env python3
"""
Move Articles link from header navigation to footer
"""

import os
import re

def remove_from_nav(content):
    """Remove Articles link from navigation menu"""
    # Pattern to match the Articles nav link
    patterns = [
        r'\s*<a href="/articles\.html" class="nav-link[^"]*">Articles</a>\n',
        r'\n\s*<a href="/articles\.html" class="nav-link[^"]*">Articles</a>',
    ]

    for pattern in patterns:
        content = re.sub(pattern, '', content)

    return content

def add_to_footer(content):
    """Add Articles link to footer"""
    # Check if footer already has Articles link in the right format
    if 'href="/articles.html"' in content and 'Platform Guides' in content:
        return content

    # Pattern 1: Look for Resources section and add Articles there
    resources_pattern = r'(<h4 style="[^"]*">Resources</h4>\s*<ul[^>]*>)'
    if re.search(resources_pattern, content):
        # Check if Articles link already exists
        if 'Platform Guides & Articles' not in content:
            replacement = r'''\1
                        <li style="margin-bottom: 0.5rem;"><a href="/articles.html" style="color: #667eea; text-decoration: none;">Platform Guides & Articles</a></li>'''
            content = re.sub(resources_pattern, replacement, content, count=1)

    # Pattern 2: Look for Information section and add Resources section before it
    elif 'Information</h4>' in content and 'Platform Guides & Articles' not in content:
        info_pattern = r'(<div>\s*<h4 style="[^"]*">Information</h4>)'
        replacement = r'''<div>
                    <h4 style="color: #667eea; margin-bottom: 1rem; font-size: 1rem; font-weight: 600;">Resources</h4>
                    <ul style="list-style: none; font-size: 0.9rem;">
                        <li style="margin-bottom: 0.5rem;"><a href="/articles.html" style="color: #667eea; text-decoration: none;">Platform Guides & Articles</a></li>
                    </ul>
                </div>

                \1'''
        content = re.sub(info_pattern, replacement, content, count=1)

    # Pattern 3: Simple footer without sections
    elif '<footer' in content and 'Platform Guides' not in content:
        # Try to add before the copyright notice
        copyright_pattern = r'(<p[^>]*>&copy; \d{4})'
        if re.search(copyright_pattern, content):
            replacement = r'<p style="margin-bottom: 1rem;"><a href="/articles.html" style="color: #667eea; text-decoration: none; margin: 0 1rem;">Platform Guides</a></p>\n            \1'
            content = re.sub(copyright_pattern, replacement, content, count=1)

    return content

def process_html_file(filepath):
    """Process a single HTML file"""
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()

        original_content = content

        # Remove from navigation
        content = remove_from_nav(content)

        # Add to footer
        content = add_to_footer(content)

        # Only write if changes were made
        if content != original_content:
            with open(filepath, 'w', encoding='utf-8') as f:
                f.write(content)
            return True

    except Exception as e:
        print(f"Error processing {filepath}: {e}")

    return False

def main():
    """Update all HTML files"""
    updated_count = 0

    # Get all HTML files in root directory
    html_files = [f for f in os.listdir('.') if f.endswith('.html')]

    for filename in html_files:
        if process_html_file(filename):
            print(f"Updated: {filename}")
            updated_count += 1
        else:
            print(f"No changes: {filename}")

    # Also update article files
    if os.path.exists('articles'):
        article_files = [f for f in os.listdir('articles') if f.endswith('.html')]
        for filename in article_files:
            filepath = os.path.join('articles', filename)
            if process_html_file(filepath):
                updated_count += 1
        print(f"Updated {len(article_files)} article files")

    print(f"\nTotal files updated: {updated_count}")

if __name__ == "__main__":
    main()
