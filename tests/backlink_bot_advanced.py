"""
Advanced Automated Backlink Submission Bot for SaveVideos.pk
Features: Proxy rotation, User-agent rotation, Smart retry, Enhanced detection
"""

import requests
from bs4 import BeautifulSoup
import time
import random
import csv
import json
import logging
from datetime import datetime
from urllib.parse import urljoin, urlparse
import re
from fake_useragent import UserAgent

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('tests/backlink_bot_advanced.log'),
        logging.StreamHandler()
    ]
)

class AdvancedBacklinkBot:
    def __init__(self, use_proxies=False, proxy_file=None):
        self.target_url = "https://savevideos.pk/"
        self.user_agent = UserAgent()
        self.use_proxies = use_proxies
        self.proxies = []
        self.current_proxy_index = 0
        self.submissions_log = []
        self.success_count = 0
        self.failure_count = 0
        self.retry_count = 0

        # Load proxies if enabled
        if use_proxies and proxy_file:
            self.load_proxies(proxy_file)

        # Load no-registration sites
        self.sites = self.load_no_registration_sites()

        # Enhanced comment templates with more variety
        self.comment_parts = {
            'greetings': [
                "Hey everyone,", "Hi there,", "Hello,", "Greetings,",
                "What's up folks,", "", ""  # Empty strings for variety
            ],
            'intro': [
                "I've been using", "Just discovered", "Found this great tool",
                "Highly recommend", "Check out", "Recently started using",
                "Great resource for", "Excellent tool for", "This is perfect for",
                "Amazing service for", "Want to share", "You should try"
            ],
            'description': [
                "downloading videos from social media",
                "saving videos from Instagram, YouTube, TikTok",
                "video downloads from multiple platforms",
                "quick video downloads", "saving social media content",
                "downloading videos without software",
                "getting videos from any platform",
                "saving videos for offline viewing",
                "downloading high-quality videos",
                "backing up social media videos",
                "downloading videos easily",
                "saving content from various platforms"
            ],
            'features': [
                "It's completely free and works instantly",
                "No registration needed, super simple",
                "Fast downloads with multiple quality options",
                "Works on mobile and desktop perfectly",
                "No ads or annoying popups", "Supports 10+ different platforms",
                "Clean interface, very user-friendly",
                "Reliable and fast processing",
                "No watermarks added to downloads",
                "Browser-based, no software needed",
                "Simple copy-paste-download process",
                "High quality downloads available"
            ],
            'benefits': [
                "Saves me tons of time",
                "Super convenient and fast",
                "Been using it for weeks now",
                "Never had any issues with it",
                "Works like a charm",
                "Exactly what I was looking for",
                "Much better than other tools",
                "Really impressed with the speed",
                "The quality is excellent",
                "Couldn't be easier to use"
            ],
            'cta': [
                "Try it out at", "Check it here:", "Visit:",
                "Available at:", "Link:", "You can find it at:",
                "Access it here:", "Get it at:", "See for yourself:",
                "Take a look:", "Here's the link:"
            ]
        }

        # Title templates with more variety
        self.title_templates = [
            "Free Video Downloader - SaveVideos.pk",
            "Download Videos from Any Platform",
            "SaveVideos.pk - Multi-Platform Video Downloader",
            "Best Free Video Downloader Tool",
            "How to Download Social Media Videos Free",
            "YouTube, Instagram, TikTok Downloader",
            "Free Online Video Downloader - All Platforms",
            "Download Videos Without Registration",
            "Fast & Free Video Downloads",
            "Multi-Platform Video Download Tool",
            "Save Videos from Instagram, YouTube, TikTok",
            "Easy Video Downloader - SaveVideos.pk",
            "Download Social Media Videos Instantly",
            "No Registration Video Downloader",
            "SaveVideos.pk - Free Video Download Service"
        ]

        # Enhanced tags
        self.tags = [
            "video downloader", "youtube downloader", "instagram downloader",
            "tiktok downloader", "free tools", "online tools", "social media",
            "video download", "download videos", "free downloader",
            "save videos", "video saver", "media downloader", "web tools",
            "online video", "video tool", "download tool"
        ]

    def load_proxies(self, proxy_file):
        """Load proxies from file"""
        try:
            with open(proxy_file, 'r') as f:
                self.proxies = [line.strip() for line in f if line.strip()]
            logging.info(f"Loaded {len(self.proxies)} proxies")
        except Exception as e:
            logging.warning(f"Could not load proxies: {e}")

    def get_next_proxy(self):
        """Get next proxy from rotation"""
        if not self.proxies:
            return None
        proxy = self.proxies[self.current_proxy_index]
        self.current_proxy_index = (self.current_proxy_index + 1) % len(self.proxies)
        return {
            'http': f'http://{proxy}',
            'https': f'https://{proxy}'
        }

    def load_no_registration_sites(self):
        """Load no-registration sites from CSV"""
        sites = []
        try:
            with open('tests/backlink_submission_sites_2025.csv', 'r', encoding='utf-8') as f:
                reader = csv.DictReader(f)
                for row in reader:
                    if row['Registration Required'].lower() == 'no':
                        sites.append(row)
            logging.info(f"Loaded {len(sites)} no-registration sites")
        except Exception as e:
            logging.error(f"Error loading sites: {e}")
        return sites

    def generate_unique_comment(self, variation='random'):
        """Generate a unique comment with multiple structural variations"""
        greeting = random.choice(self.comment_parts['greetings'])
        intro = random.choice(self.comment_parts['intro'])
        description = random.choice(self.comment_parts['description'])
        features = random.choice(self.comment_parts['features'])
        benefit = random.choice(self.comment_parts['benefits'])
        cta = random.choice(self.comment_parts['cta'])

        # Multiple structural variations
        structures = [
            f"{greeting} {intro} {self.target_url} for {description}. {features}. {benefit}!",
            f"{greeting} {cta} {self.target_url} - {intro} this for {description}. {features}.",
            f"{features}. {intro} {self.target_url} for {description}. {benefit}.",
            f"For {description}, {intro.lower()} {self.target_url}. {features}. {benefit}.",
            f"{greeting} {intro} a great tool for {description} - {self.target_url}. {features}.",
            f"{benefit}! {intro} {self.target_url} for {description}. {features}.",
            f"{cta} {self.target_url}. {intro} this tool for {description}. {features}. {benefit}!",
            f"{greeting} {description}? {cta} {self.target_url}. {features}.",
            f"{intro} {self.target_url} and {benefit.lower()}. Perfect for {description}. {features}.",
            f"{features}. Perfect for {description}. {cta} {self.target_url}."
        ]

        comment = random.choice(structures)
        # Clean up spacing
        comment = re.sub(r'\s+', ' ', comment).strip()
        comment = comment.replace(' .', '.').replace(' ,', ',')
        comment = comment.replace('  ', ' ')

        return comment

    def generate_title(self):
        """Generate a random title"""
        return random.choice(self.title_templates)

    def generate_description(self, length='medium'):
        """Generate description of varying lengths"""
        short = f"Free video downloader for YouTube, Instagram, TikTok and more. Visit {self.target_url}"

        medium = f"SaveVideos.pk is a free online tool for downloading videos from multiple social media platforms. No registration required. Fast and easy to use. {self.target_url}"

        long = f"Download videos from YouTube, Instagram, Facebook, TikTok, Twitter and more with SaveVideos.pk. This free online tool requires no registration and works directly in your browser. Simply paste a video URL and download in seconds. Supports multiple quality options and platforms. {self.target_url}"

        lengths = {'short': short, 'medium': medium, 'long': long}
        return lengths.get(length, medium)

    def get_random_tags(self, count=5):
        """Get random tags"""
        return random.sample(self.tags, min(count, len(self.tags)))

    def get_headers(self):
        """Generate random headers to avoid detection"""
        return {
            'User-Agent': self.user_agent.random,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept-Encoding': 'gzip, deflate, br',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
            'DNT': '1',
            'Referer': 'https://www.google.com/'
        }

    def create_session(self):
        """Create a new session with optional proxy"""
        session = requests.Session()
        if self.use_proxies:
            proxy = self.get_next_proxy()
            if proxy:
                session.proxies.update(proxy)
        return session

    def find_form_fields(self, soup, url):
        """Analyze page to find form fields - enhanced detection"""
        forms = soup.find_all('form')
        if not forms:
            # Try to find forms by common patterns
            logging.debug(f"No <form> tags found, looking for submission patterns")
            return None

        # Try to find the submission form
        form = None

        # Look for forms with submission-related actions
        for f in forms:
            action = f.get('action', '').lower()
            if any(keyword in action for keyword in ['submit', 'add', 'post', 'bookmark', 'create']):
                form = f
                break

        # Fallback to first or largest form
        if not form:
            form = max(forms, key=lambda f: len(f.find_all(['input', 'textarea'])))

        fields = {}

        # Find all input elements
        for input_tag in form.find_all(['input', 'textarea', 'select']):
            field_name = input_tag.get('name', '')
            field_type = input_tag.get('type', 'text')

            if field_name:
                fields[field_name] = {
                    'type': field_type,
                    'id': input_tag.get('id', ''),
                    'class': input_tag.get('class', []),
                    'placeholder': input_tag.get('placeholder', ''),
                    'required': input_tag.has_attr('required'),
                    'value': input_tag.get('value', '')
                }

        return {
            'action': form.get('action', ''),
            'method': form.get('method', 'post'),
            'enctype': form.get('enctype', ''),
            'fields': fields,
            'form_html': str(form)[:500]  # First 500 chars for debugging
        }

    def smart_fill_form(self, fields, url):
        """Intelligently fill form fields based on context"""
        data = {}

        for field_name, field_info in fields.items():
            field_lower = field_name.lower()
            placeholder = field_info.get('placeholder', '').lower()
            field_id = field_info.get('id', '').lower()

            # Combine all context
            context = f"{field_lower} {placeholder} {field_id}"

            # URL fields
            if any(keyword in context for keyword in ['url', 'link', 'website', 'site', 'web']):
                data[field_name] = self.target_url

            # Title fields
            elif any(keyword in context for keyword in ['title', 'heading', 'subject']):
                data[field_name] = self.generate_title()

            # Name fields (not URL)
            elif 'name' in context and 'user' not in context:
                data[field_name] = self.generate_title()

            # Description fields (longer text)
            elif any(keyword in context for keyword in ['desc', 'about', 'summary']):
                data[field_name] = self.generate_description('medium')

            # Comment/Content fields
            elif any(keyword in context for keyword in ['comment', 'content', 'text', 'message', 'body', 'note']):
                data[field_name] = self.generate_unique_comment()

            # Tag fields
            elif any(keyword in context for keyword in ['tag', 'keyword', 'category', 'label']):
                data[field_name] = ', '.join(self.get_random_tags())

            # Email fields
            elif any(keyword in context for keyword in ['email', 'mail']):
                data[field_name] = f"user{random.randint(10000, 99999)}@tempmail.com"

            # Username fields
            elif any(keyword in context for keyword in ['username', 'user_name', 'login']):
                data[field_name] = f"user{random.randint(10000, 99999)}"

            # Hidden or token fields
            elif field_info['type'] in ['hidden']:
                if field_info['value']:
                    data[field_name] = field_info['value']

            # Checkboxes
            elif field_info['type'] == 'checkbox':
                if any(keyword in context for keyword in ['agree', 'accept', 'term', 'condition', 'policy']):
                    data[field_name] = '1'

            # Submit buttons - usually can be omitted
            elif field_info['type'] == 'submit':
                if field_info['value']:
                    data[field_name] = field_info['value']

        return data

    def check_success(self, response, form_data):
        """Enhanced success detection"""
        # Check status code
        if response.status_code in [200, 201, 301, 302]:
            response_text = response.text.lower()

            # Success indicators
            success_patterns = [
                'success', 'thank', 'submitted', 'added', 'posted',
                'bookmark added', 'submission received', 'published',
                'saved', 'created', 'bookmarked', 'done', 'complete'
            ]

            # Error indicators
            error_patterns = [
                'error', 'fail', 'invalid', 'captcha', 'forbidden',
                'blocked', 'spam', 'banned'
            ]

            has_success = any(pattern in response_text for pattern in success_patterns)
            has_error = any(pattern in response_text for pattern in error_patterns)

            if has_success and not has_error:
                return 'success'
            elif has_error:
                return 'error'
            else:
                return 'uncertain'

        return 'failed'

    def submit_to_site(self, site_info, retry=True):
        """Submit to a specific site with retry logic"""
        url = site_info['URL']
        site_name = site_info['Site Name']

        logging.info(f"Attempting submission to {site_name} ({url})")

        session = self.create_session()

        try:
            # Visit the site
            response = session.get(url, headers=self.get_headers(), timeout=30)

            if response.status_code != 200:
                logging.warning(f"{site_name}: Got status code {response.status_code}")
                if retry and response.status_code in [429, 503]:
                    logging.info(f"{site_name}: Retrying after delay...")
                    time.sleep(30)
                    return self.submit_to_site(site_info, retry=False)
                return False

            soup = BeautifulSoup(response.text, 'html.parser')

            # Find forms
            form_info = self.find_form_fields(soup, url)

            if not form_info:
                logging.warning(f"{site_name}: No forms found")
                self.log_submission(site_name, url, 'no_form', '')
                return False

            logging.info(f"{site_name}: Found form with {len(form_info['fields'])} fields")

            # Fill form
            form_data = self.smart_fill_form(form_info['fields'], url)

            if not form_data:
                logging.warning(f"{site_name}: Could not determine form fields")
                self.log_submission(site_name, url, 'no_fields', '')
                return False

            # Prepare submission URL
            action_url = form_info['action']
            if action_url:
                if action_url.startswith('http'):
                    submit_url = action_url
                else:
                    submit_url = urljoin(url, action_url)
            else:
                submit_url = url

            logging.info(f"{site_name}: Submitting to {submit_url}")

            # Add referer
            headers = self.get_headers()
            headers['Referer'] = url

            # Submit
            if form_info['method'].lower() == 'post':
                submit_response = session.post(
                    submit_url,
                    data=form_data,
                    headers=headers,
                    timeout=30,
                    allow_redirects=True
                )
            else:
                submit_response = session.get(
                    submit_url,
                    params=form_data,
                    headers=headers,
                    timeout=30,
                    allow_redirects=True
                )

            # Check success
            status = self.check_success(submit_response, form_data)

            if status == 'success':
                logging.info(f"✓ {site_name}: Submission successful!")
                self.log_submission(site_name, url, 'success', form_data.get('title', ''))
                self.success_count += 1
                return True
            elif status == 'uncertain':
                logging.info(f"? {site_name}: Submission status uncertain")
                self.log_submission(site_name, url, 'uncertain', form_data.get('title', ''))
                return False
            else:
                logging.warning(f"✗ {site_name}: Submission failed")
                self.log_submission(site_name, url, 'failed', form_data.get('title', ''))
                self.failure_count += 1
                return False

        except requests.exceptions.Timeout:
            logging.error(f"✗ {site_name}: Request timeout")
            self.log_submission(site_name, url, 'timeout', '')
            self.failure_count += 1
            return False
        except Exception as e:
            logging.error(f"✗ {site_name}: Error - {str(e)}")
            self.log_submission(site_name, url, f'error: {str(e)[:100]}', '')
            self.failure_count += 1
            return False
        finally:
            session.close()

    def log_submission(self, site_name, url, status, title):
        """Log submission details"""
        entry = {
            'timestamp': datetime.now().isoformat(),
            'site_name': site_name,
            'url': url,
            'status': status,
            'title': title
        }
        self.submissions_log.append(entry)

    def save_results(self):
        """Save submission results"""
        filename = f"tests/submission_results_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(filename, 'w') as f:
            json.dump({
                'summary': {
                    'total_attempts': len(self.submissions_log),
                    'successes': self.success_count,
                    'failures': self.failure_count,
                    'success_rate': f"{(self.success_count/len(self.submissions_log)*100):.1f}%" if self.submissions_log else "0%"
                },
                'submissions': self.submissions_log
            }, f, indent=2)
        logging.info(f"Results saved to {filename}")
        return filename

    def run(self, max_sites=None, delay_min=15, delay_max=45):
        """Run the bot"""
        sites_to_process = self.sites[:max_sites] if max_sites else self.sites

        logging.info(f"Starting advanced bot - Processing {len(sites_to_process)} sites")
        logging.info(f"Delay: {delay_min}-{delay_max} seconds")
        if self.use_proxies:
            logging.info(f"Using {len(self.proxies)} proxies")

        for i, site in enumerate(sites_to_process, 1):
            logging.info(f"\n{'='*60}")
            logging.info(f"[{i}/{len(sites_to_process)}] {site['Site Name']}")
            logging.info(f"{'='*60}")

            self.submit_to_site(site)

            # Delay
            if i < len(sites_to_process):
                delay = random.randint(delay_min, delay_max)
                logging.info(f"\nWaiting {delay} seconds...\n")
                time.sleep(delay)

        # Save results
        results_file = self.save_results()

        # Summary
        logging.info("\n" + "="*60)
        logging.info("FINAL SUMMARY")
        logging.info("="*60)
        logging.info(f"Total: {len(self.submissions_log)}")
        logging.info(f"Success: {self.success_count}")
        logging.info(f"Failed: {self.failure_count}")
        if self.submissions_log:
            logging.info(f"Success rate: {(self.success_count/len(self.submissions_log)*100):.1f}%")
        logging.info(f"\nResults saved to: {results_file}")
        logging.info("="*60)

def main():
    print("""
    ===========================================================
        Advanced Backlink Bot - SaveVideos.pk
        Smart form detection & submission automation
    ===========================================================
    """)

    # Proxy setup
    use_proxies = input("Use proxies? (y/n): ").lower() == 'y'
    proxy_file = None
    if use_proxies:
        proxy_file = input("Proxy file path (or press Enter to skip): ").strip() or None

    # Initialize
    bot = AdvancedBacklinkBot(use_proxies=use_proxies, proxy_file=proxy_file)

    print(f"\nFound {len(bot.sites)} no-registration sites")

    # Options
    print("\nOptions:")
    print("1. Test run (3 sites, 5-10s delay)")
    print("2. Small batch (10 sites, 10-20s delay)")
    print("3. Full run (all sites, 15-45s delay)")
    print("4. Custom")

    choice = input("\nChoice (1/2/3/4): ").strip()

    configs = {
        '1': {'max_sites': 3, 'delay_min': 5, 'delay_max': 10},
        '2': {'max_sites': 10, 'delay_min': 10, 'delay_max': 20},
        '3': {'max_sites': None, 'delay_min': 15, 'delay_max': 45}
    }

    if choice in configs:
        config = configs[choice]
    elif choice == '4':
        try:
            config = {
                'max_sites': int(input("Max sites (0 for all): ")) or None,
                'delay_min': int(input("Min delay (seconds): ")),
                'delay_max': int(input("Max delay (seconds): "))
            }
        except ValueError:
            print("Invalid input. Using defaults.")
            config = configs['1']
    else:
        config = configs['1']

    print(f"\nStarting bot with config: {config}")
    print("Press Ctrl+C to stop\n")

    try:
        bot.run(**config)
    except KeyboardInterrupt:
        print("\n\nStopped by user")
        bot.save_results()
    except Exception as e:
        logging.error(f"Bot crashed: {e}")
        bot.save_results()

if __name__ == "__main__":
    main()
