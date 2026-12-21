# Slack trigger (removed, 17 Dec 2026)

Starting an agent from a Slack message and posting its answer in the thread was removed (the
owner's cut). Nothing polls Slack any more, and Settings → Apps, left with only the apps you said no to, is gone (those moved to Settings → Independence). What a
user set up is left where it is, unread: `slack.json` in the app's folder and the User OAuth Token in
the Keychain (`<slug>-slack`). An old session calling `slack_settings` is answered in one line
(`mcp::retired`). A "Reply in Slack?" card an older build saved still loads (`Approval::slack_reply`,
`store::SlackReply`) and still draws on desk and phone; answering it closes the card and posts
nothing, with one line saying so. Older chat lines keep their "From Slack · #channel" label
(`AgentMessage::via`). Slack through a claude.ai connector or the user's browser is unaffected.
