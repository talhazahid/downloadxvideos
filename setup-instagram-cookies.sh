#!/bin/bash

# Instagram Cookies Setup Script
# Helps configure Instagram authentication for the self-hosted API

set -e

echo "======================================"
echo "Instagram Cookies Setup"
echo "======================================"
echo ""

# Check if yt-dlp is installed
if ! command -v yt-dlp &> /dev/null; then
    echo "❌ yt-dlp not found. Installing..."
    pip install --upgrade yt-dlp
fi

# Show current setup
echo "Current setup:"
if [ -f .env ]; then
    if grep -q "INSTAGRAM_COOKIES" .env; then
        echo "✅ Instagram cookies configured in .env"
        grep "INSTAGRAM_COOKIES" .env
    else
        echo "⚠️  No Instagram cookies configured"
    fi
else
    echo "⚠️  No .env file found"
    touch .env
fi

echo ""
echo "Choose setup method:"
echo "1) Use cookies file (instagram_cookies.txt)"
echo "2) Use browser cookies (extract from browser)"
echo "3) Test current setup"
echo "4) Exit"
echo ""
read -p "Enter choice [1-4]: " choice

case $choice in
    1)
        echo ""
        echo "📁 Looking for instagram_cookies.txt..."
        if [ -f instagram_cookies.txt ]; then
            echo "✅ Found instagram_cookies.txt"

            # Add or update .env
            if grep -q "INSTAGRAM_COOKIES_FILE" .env; then
                sed -i 's|INSTAGRAM_COOKIES_FILE=.*|INSTAGRAM_COOKIES_FILE=instagram_cookies.txt|' .env
                echo "✅ Updated .env with cookies file path"
            else
                echo "INSTAGRAM_COOKIES_FILE=instagram_cookies.txt" >> .env
                echo "✅ Added cookies file path to .env"
            fi

            # Remove browser cookies setting if exists
            sed -i '/INSTAGRAM_COOKIES_BROWSER/d' .env

            echo ""
            echo "🧪 Testing cookies..."
            yt-dlp --cookies instagram_cookies.txt --dump-json --no-warnings \
                "https://www.instagram.com/reel/C9aZxZ_JQRS/" | head -5

            if [ $? -eq 0 ]; then
                echo "✅ Cookies are working!"
            else
                echo "❌ Cookie test failed. Make sure cookies are fresh and valid."
            fi
        else
            echo "❌ instagram_cookies.txt not found in current directory"
            echo ""
            echo "To create cookies file:"
            echo "1. Install browser extension: Get cookies.txt LOCALLY"
            echo "2. Login to Instagram in your browser"
            echo "3. Visit https://www.instagram.com"
            echo "4. Click extension and export cookies"
            echo "5. Save as instagram_cookies.txt"
            echo "6. Upload to this directory: $(pwd)"
            echo "7. Run this script again"
        fi
        ;;

    2)
        echo ""
        echo "Available browsers:"
        echo "  - chrome"
        echo "  - firefox"
        echo "  - chromium"
        echo "  - edge"
        echo "  - safari"
        echo ""
        read -p "Enter browser name: " browser

        # Add or update .env
        if grep -q "INSTAGRAM_COOKIES_BROWSER" .env; then
            sed -i "s|INSTAGRAM_COOKIES_BROWSER=.*|INSTAGRAM_COOKIES_BROWSER=$browser|" .env
            echo "✅ Updated .env with browser: $browser"
        else
            echo "INSTAGRAM_COOKIES_BROWSER=$browser" >> .env
            echo "✅ Added browser to .env: $browser"
        fi

        # Remove file cookies setting if exists
        sed -i '/INSTAGRAM_COOKIES_FILE/d' .env

        echo ""
        echo "⚠️  NOTE: This requires Instagram to be logged in on your $browser browser"
        echo ""
        echo "🧪 Testing browser cookies..."
        yt-dlp --cookies-from-browser $browser --dump-json --no-warnings \
            "https://www.instagram.com/reel/C9aZxZ_JQRS/" | head -5

        if [ $? -eq 0 ]; then
            echo "✅ Browser cookies are working!"
        else
            echo "❌ Browser cookie test failed."
            echo "Make sure:"
            echo "  1. You're logged into Instagram on $browser"
            echo "  2. $browser is closed (yt-dlp can't read cookies from running browser)"
            echo "  3. Browser profile is the default one"
        fi
        ;;

    3)
        echo ""
        echo "🧪 Testing current Instagram setup..."

        # Check .env
        if [ -f .env ]; then
            source .env

            if [ ! -z "$INSTAGRAM_COOKIES_FILE" ]; then
                echo "📁 Using cookies file: $INSTAGRAM_COOKIES_FILE"
                if [ -f "$INSTAGRAM_COOKIES_FILE" ]; then
                    yt-dlp --cookies "$INSTAGRAM_COOKIES_FILE" --dump-json --no-warnings \
                        "https://www.instagram.com/reel/C9aZxZ_JQRS/" > /dev/null 2>&1

                    if [ $? -eq 0 ]; then
                        echo "✅ Instagram cookies are working!"
                    else
                        echo "❌ Cookie test failed. Cookies may be expired."
                    fi
                else
                    echo "❌ Cookies file not found: $INSTAGRAM_COOKIES_FILE"
                fi

            elif [ ! -z "$INSTAGRAM_COOKIES_BROWSER" ]; then
                echo "🌐 Using browser cookies: $INSTAGRAM_COOKIES_BROWSER"
                yt-dlp --cookies-from-browser "$INSTAGRAM_COOKIES_BROWSER" --dump-json --no-warnings \
                    "https://www.instagram.com/reel/C9aZxZ_JQRS/" > /dev/null 2>&1

                if [ $? -eq 0 ]; then
                    echo "✅ Browser cookies are working!"
                else
                    echo "❌ Browser cookie test failed."
                fi

            else
                echo "⚠️  No Instagram cookies configured"
                echo "Run this script and choose option 1 or 2 to setup"
            fi
        else
            echo "⚠️  No .env file found"
        fi
        ;;

    4)
        echo "Exiting..."
        exit 0
        ;;

    *)
        echo "❌ Invalid choice"
        exit 1
        ;;
esac

echo ""
echo "======================================"
echo "Next steps:"
echo "1. Restart the server: pm2 restart video-downloader"
echo "2. Check health: curl http://localhost:3000/api/health"
echo "3. Test Instagram API: curl -X POST http://localhost:3000/api/instagram/links \\"
echo "     -H 'Content-Type: application/json' \\"
echo "     -d '{\"url\":\"https://www.instagram.com/reel/C9aZxZ_JQRS/\"}'"
echo "======================================"
