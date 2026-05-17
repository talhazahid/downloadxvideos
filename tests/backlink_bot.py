"""
Automated Backlink Submission Bot for SaveVideos.pk
Posts unique comments with hyperlinks to no-registration platforms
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
        logging.FileHandler('tests/backlink_bot.log'),
        logging.StreamHandler()
    ]
)

class BacklinkBot:
    def __init__(self):
        self.target_url = "https://savevideos.pk/"
        self.user_agent = UserAgent()
        self.session = requests.Session()
        self.submissions_log = []
        self.success_count = 0
        self.failure_count = 0

        # Load no-registration sites
        self.sites = self.load_no_registration_sites()

        # Comment templates - will be randomly combined for uniqueness
        self.comment_templates = {
            'intro': [
                "I've been using",
                "Just discovered",
                "Found this great tool",
                "Highly recommend",
                "Check out",
                "Recently started using",
                "Great resource for",
                "Excellent tool for",
                "This is perfect for",
                "Amazing service for"
            ],
            'description': [
                "downloading videos from social media",
                "saving videos from Instagram, YouTube, TikTok",
                "video downloads from multiple platforms",
                "quick video downloads",
                "saving social media content",
                "downloading videos without software",
                "getting videos from any platform",
                "saving videos for offline viewing",
                "downloading high-quality videos",
                "backing up social media videos"
            ],
            'features': [
                "It's completely free and works instantly",
                "No registration needed, super simple",
                "Fast downloads with multiple quality options",
                "Works on mobile and desktop perfectly",
                "No ads or annoying popups",
                "Supports 10+ different platforms",
                "Clean interface, very user-friendly",
                "Reliable and fast processing",
                "No watermarks added to downloads",
                "Browser-based, no software needed"
            ],
            'cta': [
                "Try it out at",
                "Check it here:",
                "Visit:",
                "Available at:",
                "Link:",
                "You can find it at:",
                "Access it here:",
                "Get it at:",
                "See for yourself:",
                "Take a look:"
            ]
        }

        # Title templates
        self.title_templates = [
            "Free Video Downloader - SaveVideos.pk",
            "Download Videos from Any Platform - SaveVideos.pk",
            "SaveVideos.pk - Multi-Platform Video Downloader",
            "Best Free Video Downloader Tool",
            "How to Download Social Media Videos Free",
            "SaveVideos.pk - YouTube, Instagram, TikTok Downloader",
            "Free Online Video Downloader - All Platforms",
            "Download Videos Without Registration",
            "SaveVideos.pk - Fast & Free Video Downloads",
            "Multi-Platform Video Download Tool"
        ]

        # Tags for bookmarking sites
        self.tags = [
            "video downloader", "youtube downloader", "instagram downloader",
            "tiktok downloader", "free tools", "online tools", "social media",
            "video download", "download videos", "free downloader"
        ]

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

    def generate_unique_comment(self):
        """Generate a unique comment by combining random templates"""
        intro = random.choice(self.comment_templates['intro'])
        description = random.choice(self.comment_templates['description'])
        features = random.choice(self.comment_templates['features'])
        cta = random.choice(self.comment_templates['cta'])

        # Randomly vary the structure
        structures = [
            f"{intro} {self.target_url} for {description}. {features}. {cta} {self.target_url}",
            f"{intro} a tool for {description}. {features}. {cta} {self.target_url}",
            f"{cta} {self.target_url} - {intro} this for {description}. {features}.",
            f"{features}. {intro} {self.target_url} for {description}.",
            f"For {description}, {intro.lower()} {self.target_url}. {features}."
        ]

        comment = random.choice(structures)
        return comment

    def generate_title(self):
        """Generate a random title"""
        return random.choice(self.title_templates)

    def get_random_tags(self, count=5):
        """Get random tags"""
        return random.sample(self.tags, min(count, len(self.tags)))

    def get_headers(self):
        """Generate random headers to avoid detection"""
        return {
            'User-Agent': self.user_agent.random,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1'
        }

    def find_form_fields(self, soup):
        """Analyze page to find form fields"""
        forms = soup.find_all('form')
        if not forms:
            return None

        # Try to find the submission form (usually the largest one or first one)
        form = forms[0]
        fields = {}

        for input_tag in form.find_all(['input', 'textarea', 'select']):
            field_name = input_tag.get('name', '')
            field_type = input_tag.get('type', 'text')

            if field_name:
                fields[field_name] = {
                    'type': field_type,
                    'id': input_tag.get('id', ''),
                    'class': input_tag.get('class', []),
                    'placeholder': input_tag.get('placeholder', ''),
                    'required': input_tag.has_attr('required')
                }

        return {
            'action': form.get('action', ''),
            'method': form.get('method', 'post'),
            'fields': fields
        }

    def guess_field_values(self, fields):
        """Intelligently guess what each field should contain"""
        data = {}

        for field_name, field_info in fields.items():
            field_lower = field_name.lower()
            placeholder_lower = field_info.get('placeholder', '').lower()

            # URL fields
            if any(keyword in field_lower for keyword in ['url', 'link', 'website', 'site']):
                data[field_name] = self.target_url

            # Title fields
            elif any(keyword in field_lower for keyword in ['title', 'name', 'subject', 'heading']):
                data[field_name] = self.generate_title()

            # Description/Comment fields
            elif any(keyword in field_lower for keyword in ['desc', 'comment', 'content', 'text', 'message', 'body']):
                data[field_name] = self.generate_unique_comment()

            # Tag fields
            elif any(keyword in field_lower for keyword in ['tag', 'keyword', 'category']):
                data[field_name] = ', '.join(self.get_random_tags())

            # Email fields (use temporary/fake email)
            elif any(keyword in field_lower for keyword in ['email', 'mail']):
                data[field_name] = f"user{random.randint(1000, 9999)}@tempmail.com"

            # Hidden or token fields - keep original value if present
            elif field_info['type'] in ['hidden', 'token', 'csrf']:
                # Will be filled from page content
                pass

            # Checkboxes - usually terms acceptance
            elif field_info['type'] == 'checkbox':
                if any(keyword in field_lower for keyword in ['agree', 'accept', 'term', 'condition']):
                    data[field_name] = '1'

        return data

    def submit_to_site(self, site_info):
        """Attempt to submit to a specific site"""
        url = site_info['URL']
        site_name = site_info['Site Name']

        logging.info(f"Attempting submission to {site_name} ({url})")

        try:
            # Step 1: Visit the site to get the form
            response = self.session.get(url, headers=self.get_headers(), timeout=30)

            if response.status_code != 200:
                logging.warning(f"{site_name}: Got status code {response.status_code}")
                return False

            soup = BeautifulSoup(response.text, 'html.parser')

            # Step 2: Find and analyze forms
            form_info = self.find_form_fields(soup)

            if not form_info:
                logging.warning(f"{site_name}: No forms found on page")
                return False

            logging.info(f"{site_name}: Found form with {len(form_info['fields'])} fields")

            # Step 3: Fill form data
            form_data = self.guess_field_values(form_info['fields'])

            # Step 4: Get hidden field values from the page
            for field_name, field_info in form_info['fields'].items():
                if field_info['type'] == 'hidden':
                    hidden_input = soup.find('input', {'name': field_name})
                    if hidden_input and hidden_input.get('value'):
                        form_data[field_name] = hidden_input.get('value')

            # Step 5: Prepare submission URL
            action_url = form_info['action']
            if action_url:
                if action_url.startswith('http'):
                    submit_url = action_url
                else:
                    submit_url = urljoin(url, action_url)
            else:
                submit_url = url

            logging.info(f"{site_name}: Submitting to {submit_url}")
            logging.debug(f"{site_name}: Form data: {form_data}")

            # Step 6: Submit the form
            if form_info['method'].lower() == 'post':
                submit_response = self.session.post(
                    submit_url,
                    data=form_data,
                    headers=self.get_headers(),
                    timeout=30,
                    allow_redirects=True
                )
            else:
                submit_response = self.session.get(
                    submit_url,
                    params=form_data,
                    headers=self.get_headers(),
                    timeout=30,
                    allow_redirects=True
                )

            # Step 7: Check if submission was successful
            success_indicators = [
                'success', 'thank', 'submitted', 'added', 'posted',
                'bookmark added', 'submission received', 'published'
            ]

            response_text = submit_response.text.lower()
            is_success = any(indicator in response_text for indicator in success_indicators)

            if is_success or submit_response.status_code in [200, 201]:
                logging.info(f"✓ {site_name}: Submission successful!")
                self.log_submission(site_name, url, 'success', form_data.get('title', ''))
                return True
            else:
                logging.warning(f"✗ {site_name}: Submission may have failed (status: {submit_response.status_code})")
                self.log_submission(site_name, url, 'uncertain', form_data.get('title', ''))
                return False

        except requests.exceptions.Timeout:
            logging.error(f"✗ {site_name}: Request timeout")
            self.log_submission(site_name, url, 'timeout', '')
            return False
        except Exception as e:
            logging.error(f"✗ {site_name}: Error - {str(e)}")
            self.log_submission(site_name, url, f'error: {str(e)}', '')
            return False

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

        if status == 'success':
            self.success_count += 1
        else:
            self.failure_count += 1

    def save_results(self):
        """Save submission results to file"""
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

    def run(self, max_sites=None, delay_min=10, delay_max=30):
        """Run the bot to submit to all no-registration sites"""
        sites_to_process = self.sites[:max_sites] if max_sites else self.sites

        logging.info(f"Starting bot - Will process {len(sites_to_process)} sites")
        logging.info(f"Delay between submissions: {delay_min}-{delay_max} seconds")

        for i, site in enumerate(sites_to_process, 1):
            logging.info(f"\n[{i}/{len(sites_to_process)}] Processing {site['Site Name']}")

            success = self.submit_to_site(site)

            # Random delay to avoid detection
            if i < len(sites_to_process):
                delay = random.randint(delay_min, delay_max)
                logging.info(f"Waiting {delay} seconds before next submission...\n")
                time.sleep(delay)

        # Save results
        self.save_results()

        # Print summary
        logging.info("\n" + "="*60)
        logging.info("SUBMISSION SUMMARY")
        logging.info("="*60)
        logging.info(f"Total attempts: {len(self.submissions_log)}")
        logging.info(f"Successes: {self.success_count}")
        logging.info(f"Failures: {self.failure_count}")
        if self.submissions_log:
            success_rate = (self.success_count/len(self.submissions_log)*100)
            logging.info(f"Success rate: {success_rate:.1f}%")
        logging.info("="*60)

def main():
    """Main function"""
    print("""
    ===========================================================
           SaveVideos.pk Backlink Submission Bot
           Automated posting to no-registration sites
    ===========================================================
    """)

    # Initialize bot
    bot = BacklinkBot()

    print(f"\nFound {len(bot.sites)} no-registration sites to process")

    # Get user preferences
    while True:
        choice = input("\nOptions:\n1. Test run (3 sites)\n2. Process all sites\n3. Custom number\n\nChoice (1/2/3): ").strip()

        if choice == '1':
            max_sites = 3
            delay_min, delay_max = 5, 10
            break
        elif choice == '2':
            max_sites = None
            delay_min, delay_max = 10, 30
            break
        elif choice == '3':
            try:
                max_sites = int(input("How many sites? "))
                delay_min = int(input("Minimum delay (seconds)? "))
                delay_max = int(input("Maximum delay (seconds)? "))
                break
            except ValueError:
                print("Invalid input. Please try again.")
        else:
            print("Invalid choice. Please try again.")

    # Run the bot
    print(f"\nStarting bot...")
    print(f"Processing up to {max_sites if max_sites else 'all'} sites")
    print(f"Delay: {delay_min}-{delay_max} seconds between submissions")
    print("\nPress Ctrl+C to stop at any time\n")

    try:
        bot.run(max_sites=max_sites, delay_min=delay_min, delay_max=delay_max)
    except KeyboardInterrupt:
        print("\n\nBot stopped by user")
        bot.save_results()
    except Exception as e:
        logging.error(f"Bot crashed: {e}")
        bot.save_results()

if __name__ == "__main__":
    main()
