#!/usr/bin/env python3
"""
Fix article page backgrounds to white and ensure Google Analytics
"""

import os
import re

def fix_background_and_analytics(content):
    """Change gradient background to white"""

    # Replace gradient background with white
    content = re.sub(
        r'background:\s*linear-gradient\(135deg,\s*#667eea\s*0%,\s*#764ba2\s*100%\);',
        'background: #ffffff;',
        content
    )

    # Ensure Google Analytics is present
    if 'gtag.js?id=G-PYVFF0EYN3' not in content:
        # Add GA after <head>
        ga_code = '''    <script async src="https://www.googletagmanager.com/gtag/js?id=G-PYVFF0EYN3"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', 'G-PYVFF0EYN3');
    </script>

'''
        content = re.sub(r'(<head>\s*)', r'\1' + ga_code, content)

    return content

def process_html_file(filepath):
    """Process a single HTML file"""
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()

        original_content = content

        # Fix background and analytics
        content = fix_background_and_analytics(content)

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
