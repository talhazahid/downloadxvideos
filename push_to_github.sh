#!/bin/bash

echo '========================================='
echo 'GitHub Push Setup'
echo '========================================='
echo ''
echo 'To push your changes to GitHub, you need a Personal Access Token.'
echo ''
echo 'If you do not have one, create it here:'
echo 'https://github.com/settings/tokens/new'
echo ''
echo 'Required permissions: repo (Full control of private repositories)'
echo ''
echo '========================================='
echo ''

read -p 'Enter your GitHub username: ' GH_USER
read -sp 'Enter your GitHub Personal Access Token: ' GH_TOKEN
echo ''
echo ''

# Create credential file
cat > ~/.git-credentials << CREDS
https://:@github.com
CREDS

chmod 600 ~/.git-credentials

echo 'Credentials saved. Pushing to GitHub...'
echo ''

cd /home/ubuntu/savevideospk
git push origin main

if [ $? -eq 0 ]; then
    echo ''
    echo '========================================='
    echo 'SUCCESS! Changes pushed to GitHub.'
    echo '========================================='
else
    echo ''
    echo 'Push failed. Please check your credentials and try again.'
    rm ~/.git-credentials
fi
