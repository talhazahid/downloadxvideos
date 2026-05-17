#!/usr/bin/env python3
"""
Update navigation and footer in all HTML files
"""

import os
import re

def update_nav_menu(content):
    """Add Articles link to navigation menu"""
    # Pattern to find nav-links section and add Articles link if not present
    if '<a href="/articles.html"' not in content and 'class="nav-link"' in content:
        # Find the nav-links div and add Articles link after Home
        nav_pattern = r'(<a href="/index\.html" class="nav-link[^"]*">Home</a>)'
        replacement = r'\1\n                <a href="/articles.html" class="nav-link">Articles</a>'
        content = re.sub(nav_pattern, replacement, content)

    return content

def update_footer(content):
    """Add Articles section to footer"""
    # Check if footer already has Articles section
    if 'href="/articles.html"' in content:
        return content

    # Find footer and add Articles section
    footer_pattern = r'(<h4 style="[^"]*">Information</h4>\s*<ul[^>]*>)'
    if re.search(footer_pattern, content):
        replacement = r'''<h4 style="color: #667eea; margin-bottom: 1rem; font-size: 1rem; font-weight: 600;">Resources</h4>
                    <ul style="list-style: none; font-size: 0.9rem;">
                        <li style="margin-bottom: 0.5rem;"><a href="/articles.html" style="color: #667eea; text-decoration: none;">Platform Guides & Articles</a></li>
                    </ul>
                </div>

                <!-- Information -->
                <div>
                    \1'''
        content = re.sub(footer_pattern, replacement, content)

    return content

def process_html_file(filepath):
    """Process a single HTML file"""
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()

        original_content = content

        # Update navigation
        content = update_nav_menu(content)

        # Update footer
        content = update_footer(content)

        # Only write if changes were made
        if content != original_content:
            with open(filepath, 'w', encoding='utf-8') as f:
                f.write(content)
            return True

    except Exception as e:
        print(f"Error processing {filepath}: {e}")

    return False

def main():
    """Update all HTML files in root directory"""
    updated_count = 0

    # Get all HTML files in root directory
    html_files = [f for f in os.listdir('.') if f.endswith('.html') and f != 'articles.html']

    for filename in html_files:
        if process_html_file(filename):
            print(f"Updated: {filename}")
            updated_count += 1
        else:
            print(f"Skipped: {filename}")

    print(f"\nTotal files updated: {updated_count}")

if __name__ == "__main__":
    main()
