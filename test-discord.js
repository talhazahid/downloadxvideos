#!/usr/bin/env node

/**
 * Test Discord Webhook
 * Quick script to test Discord notifications
 */

require('dotenv').config();
const axios = require('axios');

async function testDiscord() {
    console.log('🧪 Testing Discord Webhook...\n');

    const webhookUrl = process.env.DISCORD_WEBHOOK;

    if (!webhookUrl) {
        console.error('❌ DISCORD_WEBHOOK not configured in .env');
        console.log('\nAdd this to your .env file:');
        console.log('DISCORD_WEBHOOK=https://discord.com/api/webhooks/YOUR_WEBHOOK_ID/TOKEN');
        process.exit(1);
    }

    try {
        console.log('📤 Sending test message to Discord...');

        const embed = {
            title: '🧪 Test Message',
            description: 'This is a test from SaveVideosPK monitoring system!',
            color: 0x00ff00, // Green
            fields: [
                {
                    name: '✅ Status',
                    value: 'Discord integration is working!',
                    inline: false
                },
                {
                    name: '⏰ Time',
                    value: new Date().toLocaleString(),
                    inline: false
                }
            ],
            footer: {
                text: 'SaveVideosPK Platform Monitor'
            },
            timestamp: new Date().toISOString()
        };

        await axios.post(webhookUrl, {
            content: '@everyone 🎉 Test notification!',
            allowed_mentions: { parse: ['everyone'] },
            embeds: [embed]
        });

        console.log('✅ Test message sent successfully!');
        console.log('✅ Check your Discord channel for the message\n');
        process.exit(0);

    } catch (error) {
        console.error('❌ Test failed:', error.message);

        if (error.response) {
            console.error('Status:', error.response.status);
            console.error('Error:', error.response.data);
        }

        console.log('\nMake sure your webhook URL is correct!');
        process.exit(1);
    }
}

testDiscord();
