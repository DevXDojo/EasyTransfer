<div align="center">

<a href="assets/example-zh-cn.png">
  <picture>
    <source media="(max-width: 600px)" srcset="assets/portrait-zh-cn.png">
    <img src="assets/og-image-zh-cn.png" alt="两台设备通过 EasyTransfer 互传灯塔照片和徒步手册">
  </picture>
</a>

**[立即体验](https://file.ch3nyang.top/)** &nbsp;·&nbsp; [桌面截图](assets/example-zh-cn.png) &nbsp;·&nbsp; [English](README.md)

</div>

EasyTransfer 通过 WebRTC 在两个浏览器之间传输文件和消息。无需注册账号，信令服务器只负责协助建立连接。[^1]

## 使用方法

1. 在两台设备上打开 [EasyTransfer](https://file.ch3nyang.top/)，输入对方的四位设备码，或扫描对方的二维码。
2. 点击「连接」，在另一台设备上核对请求方的设备码并点击「接受」。如开启设备发现，使用相同公网出口且也开启了发现功能的用户可以看到你的设备码。
3. 拖入文件、选择文件夹、粘贴图片或发送文字。文件夹内的文件可逐个下载。自动下载默认关闭。
4. 桌面端并排显示发送与接收记录。手机端合并收发记录，优先显示进行中和已暂停的任务。可以直接暂停、取消或重试。清空记录后，对应的下载链接和未完成的续传数据会一并移除。

## 大文件和断点续传

- 两端均使用 v4 且浏览器支持 Web Crypto 时，接收端会逐块校验。超过 128 MiB 的文件需要接收方点击「保存」。支持直接写盘的浏览器会边接收边写入指定位置。其他浏览器使用内存接收，单文件上限为 1 GiB。实际可传大小还取决于设备内存和磁盘空间。
- 传输中断后，请保留双方的原标签页，在 15 分钟内重新连接相同的两台设备，再由发送方点击「继续」。传输会从接收方已连续写入的位置恢复。刷新、关闭页面或清空相关记录后需要重新传输。
- 旧协议的单文件上限为 4080 MiB。与不支持回执的旧客户端通信时，发送结果会显示为「未确认」。空文件需要对方支持回执。

## 功能特点

是什么让 EasyTransfer 与众不同？

- 🫣 **匿名**：不需要注册账号，不需要登录，不需要提供任何个人信息
- 🔒 **加密**：默认加密，确保文件传输的安全性
- 🔄 **端到端**：文件直接从发送方传输到接收方，不经过服务器[^1]
- 🌐 **跨网络**：同时支持局域网和公网之间的文件传输
- 🛠️ **易用**：核对四位设备码后确认连接
- 📎 **多媒体消息**：支持发送文字及多种文件类型，还支持拍照发送
- ⚙️ **自定义设置**：所有模块均可以自定义及自行部署

## 自行部署

信令服务、Nginx 和临时 TURN 凭据的配置见[部署指南](deploy/README.md)。在「设置」中可以预览主题。进入「网络设置」可调整并行通道上限，并通过表单或逐行 JSON 编辑 ICE 服务器。保存的网络配置将在下次连接时生效。

## 贡献本项目

如果您想为本项目贡献代码，请参照[贡献指南](https://github.com/DevXDojo/EasyTransfer/blob/main/CONTRIBUTING.md)。

## 更新日志

请参照 [CHANGELOG](https://github.com/DevXDojo/EasyTransfer/blob/main/CHANGELOG.md)。

[^1]: 无法直连时，TURN 服务会中继加密流量。信令服务器不接收文件内容。

<div align="center">
  <img src="assets/sponsor.png" alt="Sponsor EasyTransfer"/>
  <p>Made with ❤️ by the EasyTransfer Team</p>
</div>
