# Tempus Genesis Discord Bot v3

A premium Discord community management bot for Tempus Genesis, built with discord.js v14.

This is a private portfolio and community operations project focused on branded onboarding, staff workflows, and server support automation.

## Features

- Branded bot profile and presence
- Receptionist-style welcome message
- Premium welcome banner embed
- Multi-category ticket panel
- Private ticket channels
- Staff-only claim, close, reopen, and delete controls
- Founder/Moderator role-based permissions
- Config-driven channel and role IDs

## Tech Stack

- Node.js
- discord.js v14
- JavaScript

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file in the project root:

```env
CLIENT_TOKEN=your_discord_bot_token_here
```

3. Configure channel IDs, role IDs, and feature settings in:

```text
src/config.js
```

4. Start the bot:

```bash
npm run start
```

or:

```bash
node .
```

## Environment Safety

Never commit `.env` or share your Discord bot token. The token gives full access to the bot account and should stay private.

## Project Notes

This bot is tailored for Tempus Genesis community operations. It keeps the original DiscordJS-V14-Bot-Template handler structure while adding production-style features for welcome flow, branded presence, and support ticket management.

## Credit

Built from DiscordJS-V14-Bot-Template.
