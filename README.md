<div align="center">

<a href="assets/example.png">
  <picture>
    <source media="(max-width: 600px)" srcset="assets/portrait.png">
    <img src="assets/og-image.png" alt="EasyTransfer sharing a photo and a travel guide between two devices">
  </picture>
</a>

**[Open app](https://file.ch3nyang.top/)** &nbsp;·&nbsp; [Screenshot](assets/example.png) &nbsp;·&nbsp; [简体中文](README_ZH-cn.md)

</div>

EasyTransfer shares files and messages between two browsers using WebRTC. No account is required. The signaling service helps the devices connect, and the file stays on the two devices.[^1]

## How to use

1. Open [EasyTransfer](https://file.ch3nyang.top/) on both devices. Enter the four-character code from the other device or scan its QR code.
2. Select **Connect**. Check the requesting device code on the other screen and choose **Accept**. Optional discovery shares codes with other opted-in users on the same public IP address.
3. Drop files, select a folder, paste an image or send text. Each folder entry downloads separately. Automatic downloads are off by default.
4. Desktop shows incoming and outgoing items side by side. On phones both directions share a list with active and paused transfers at the top. Use the controls beside each file to pause, cancel or retry. Clearing finished items releases their downloads and discards interrupted transfers.

## Large files and interrupted transfers

- With two v4 peers and Web Crypto available, the receiver verifies each chunk. Files over 128 MiB require an explicit **Save** action. Supported browsers stream to a selected file. Other browsers buffer in memory and reject files over 1 GiB. Available memory and disk space still apply.
- To resume after an interruption, keep both tabs open, reconnect the same devices within 15 minutes and choose **Resume** on the sender. The receiver reports the next contiguous chunk. Refreshing, closing a tab or clearing the partial transfer discards that position.
- The legacy wire format supports up to 4080 MiB. Peers without delivery receipts show unconfirmed transfers. Empty files require a peer with receipt support.

## Features

What makes EasyTransfer different? It's these features:

- 🫣 **Anonymous**: No need to register an account, log in, or provide any personal information
- 🔒 **Encrypted**: Default encryption ensures the security of file transfer
- 🔄 **End-to-end**: Files are transferred directly from the sender to the receiver without going through the server[^1]
- 🌐 **Cross-network**: Supports file transfer between LAN and WAN
- 🛠️ **Easy to use**: Use a four-character code and confirm the connection
- 📎 **Multimedia messages**: Supports sending text and various file types, and also supports sending photos
- ⚙️ **Custom settings**: All modules can be customized and deployed by yourself

## Self-deployment

See the [deployment guide](deploy/README.md) for signaling, Nginx and temporary TURN credentials. Preview themes in Settings. In Network settings, edit ICE servers using the form or one JSON object per line and choose the channel limit. Saved network changes take effect on the next connection.

## Contributing

If you want to contribute code to this project, please refer to the [Contribution Guide](https://github.com/DevXDojo/EasyTransfer/blob/main/CONTRIBUTING.md).

## Changelog

Please refer to the [CHANGELOG](https://github.com/DevXDojo/EasyTransfer/blob/main/CHANGELOG.md).

[^1]: If a direct connection is unavailable, TURN relays the encrypted traffic. The signaling server does not receive file data.

<div align="center">
  <img src="assets/sponsor.png" alt="Sponsor EasyTransfer"/>
  <p>Made with ❤️ by the EasyTransfer Team</p>
</div>
