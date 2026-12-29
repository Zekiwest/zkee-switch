# ZKee Switch 0.3.3

`main` 为 ZKee 正式环境源码。登录、设备管理和充值使用 `https://zkee.ai`，模型调用使用 `https://api.zkee.ai`。需要测试环境时，请切换至 [moon 分支](https://github.com/199100214/zkee-switch/tree/moon)。测试版凭证与备份独立保存。两种版本会修改同一台电脑的应用活动配置，切换环境前请先恢复备份。

桌面应用使用 Electron，复用已确认的工作台样式，参考 CC Switch v3.20.4 的直连配置格式。只管理官方桌面应用，不开启本地代理。

## 接入前

1. 先发布配套的 New API 后端与网站授权页，按 [服务端接入说明](SERVER.md) 完成数据库迁移。正式站须同时开放网页、管理 API 和模型接口。客户端会检查服务端是否声明支持 WorkBuddy。
2. Windows x64 构建路径为 `release/Zkee-Switch-0.3.3-win-x64.exe`。[正式版下载仓库](https://github.com/199100214/zkee-switch-package) 与源码独立。登录时，网站会显示专属密钥授权说明。点击授权后客户端匹配本机已安装的应用和账户可用的分组。
3. 用户可以使用默认分组或手动选择分组。缺少应用时会在浏览器中打开官方下载地址，用户按系统提示完成安装。Zkee 在等待页面每隔约 4 秒检查一次，最长约 9 分钟，亦可立即检查。已有应用可跳过下载。首次配置前建议完全退出目标应用，避免与 CC Switch 同时写入。
4. 应用配置后可从工作台启动。若目标应用正在运行，需要先退出再打开才能确保加载新配置。环境检测会检查设备授权、安装状态和本地文件，不会发送付费推理请求。官方应用版本变化、分组上游协议和实际可用模型仍需真机验证。

## 发布与强制更新

从 0.3.0 起，客户端在启动时、运行期间每 10 分钟和重新获得焦点时检查 ZKee 的更新设置。焦点检查间隔至少 1 分钟。也可从“设置 → 检查更新”手动检查。新版本应先在独立的公开 GitHub 仓库中发布，之后在 New API 超级管理员后台的“系统设置 → 站点与品牌 → 桌面端更新”填写仓库和版本。详见 [发布步骤](SERVER.md#github-releases)。

普通提醒可以稍后处理。低于最低版本时，桌面管理器会显示不可跳过的更新窗口。下载由系统浏览器完成，用户打开安装包进行升级。Windows 用同一应用标识覆盖安装。macOS 在“应用程序”中替换旧版。客户端不自动执行下载文件。

0.2.0 没有新版弹窗，首次升级需向用户提供新版下载链接。后台关闭更新限制后，用户可重新检查。若曾收到强制更新要求，本机断网或异常响应不会自动取消。独立运行的 Codex、Claude、WorkBuddy 仍使用已下发的模型密钥，桌面端升级限制不影响这些直连请求。

## 主题与操作系统

登录页和工作台右上角可点月亮或太阳图标切换白色和黑色主题。“设置”里也能切换，默认白色，偏好保存在本机。登录授权窗在独立临时会话中跟随客户端配色。按钮和菜单使用 New API 的中性色。

正式应用读取当前操作系统，右上角的系统名只作显示。Windows x64 用户使用 EXE。Mac 用户下载对应的 DMG，Apple 芯片选 arm64，Intel 芯片选 x64，打开后将应用拖进“应用程序”。两套系统在安装 Codex 和 Claude 时会打开各自的官方安装链接。WorkBuddy 会打开国内版官网，由用户选择对应系统的安装包。

## 配置与恢复

0.3.3 修复了未配置 Apple Developer ID 证书时 macOS DMG 安装包缺失 `_CodeSignature/CodeResources` 资源封套、导致 Apple Silicon Mac 误报“应用已损坏”的问题，并在 CI 中新增 DMG 挂载与签名封套校验。

0.3.2 让 WorkBuddy 的 GPT 和 Codex 模型直接使用 OpenAI Responses。其他对话模型继续使用 Chat Completions。旧版用户升级后请重新配置一次 WorkBuddy 并重启它。缓存命中取决于上游和请求内容。

0.3.1 修复了 WorkBuddy 的空模型列表和旧版数组配置无法导入的问题。原文件只有 [] 时也可以直接点击「一键配置」，无需手动编辑或删除文件。恢复首次接入前的备份会还原原始格式。

- Codex 使用 `CODEX_HOME` 或用户目录下的 `.codex/config.toml`，仅管理默认模型、默认供应商和独立的 `model_providers.zkee_switch` 段。常见格式保留注释，复杂 TOML 可能重新序列化。不会打开或改写 `auth.json`。Windows 上识别 `OpenAI.Codex` 包，包括显示为 ChatGPT 的版本。
- Claude Desktop 使用 `Claude-3p/configLibrary` 下独立的 Zkee Profile，在普通和 3P 配置里设置部署模式。Windows 目录位于 `LOCALAPPDATA`，macOS 位于 `~/Library/Application Support`。采用直连模式，不开启通配网络权限。
- WorkBuddy 国内版使用 `~/.workbuddy/models.json`，也支持绝对路径 `WORKBUDDY_CONFIG_DIR`。按模型写入 `/v1/responses`（`api: "openai-responses"`）或 `/v1/chat/completions` 和独立的专属密钥，只替换标有 `zkeeSwitch: "zkee"` 的条目。默认模型 ID 与其他条目重名时取消写入，其他重复模型跳过。已有非空的可见模型列表会同步更新。首次使用请重启 WorkBuddy 并在模型列表选择 Zkee 对应模型。海外版 WorkBuddy AI 使用不同目录，当前不接管。
- 为让官方应用在 Zkee 关闭后仍能工作，模型密钥会写入相应的客户端配置文件。不要分享配置文件。设备管理凭证和本地备份用操作系统提供的密钥加密，位于 Electron 用户数据目录的 `switch.v1` 与 `history` 中。管理后台不会接收原有本地配置。
- 恢复操作会在保存当前版本后，还原备份时的整份文件。恢复受管分组需要该分组仍可用，并以当前用户的专属密钥为准。返回原配置不会自动注销专属密钥。卸载前如需完全退出 Zkee，先恢复原配置，再从设备管理撤销本机授权。仅退出登录会保留已配置应用的调用权限。

## 构建

使用 Node.js 24 和 npm。运行 `npm ci`、`npm test`、`npm run test:electron`，然后用 `npm start` 启动，或在 Windows 上用 `npm run dist:win` 打包。若已安装本地 Electron，可在命令后追加 `-- --config.electronDist=node_modules/electron/dist`。原生窗口测试使用隔离目录、测试账号响应和仿真的应用启动器，不使用用户密钥。

在 macOS 上运行 `npm run dist:mac` 构建 Apple Silicon 和 Intel DMG。用 `npm run dist:mac:universal` 可以单独构建通用版。未配置开发者证书时，`scripts/mac-sign.cjs` 会在打包阶段自动执行由内向外的整包 Ad-hoc 签名并校验资源封套；配置 `CSC_LINK` 等开发者证书后自动切换为正式证书签名与公证。仓库提供手动触发的 `.github/workflows/desktop.yml`，构建后自动挂载 DMG 执行 `codesign --verify --deep --strict` 校验。面向公众分发前，请配置 Windows 代码签名及 macOS Developer ID 签名和公证。

## 离线交互原型

用 Chrome、Edge 或 Safari 打开 `Zkee-Switch.html`。这是独立的离线文件，可以单独复制到另一台电脑。刷新页面即恢复初始演示数据，仅保留主题偏好。

## 建议体验顺序

1. 在工作台点击右上角的“首次使用”，用演示账号登录。界面会模拟同步分组、自动创建三款应用的专属密钥和检查本机安装情况。点击“退出体验”可以返回之前的工作台。
2. 直接尝试“一键安装并配置”，或点击应用卡片的“…”后选择“模拟检测到已有安装”，跳过下载步骤。安装过程中可以取消。
3. 点击分组查看可用的模型和计费倍率，选择其他分组。已配置应用的切换会保存原配置，可以在“配置备份”中恢复。
4. 点击右上角的系统名称切换 Windows 与 macOS。两台演示设备共享账户余额，各自保存分组、授权和备份。
5. 从“设备管理”撤销一台设备的授权，再切换到该设备查看效果。单纯退出管理账号会保留应用授权。

## 范围

- 账号、余额、用量、分组、倍率、模型和安装状态都是演示数据。不会发起网络请求、收费、读取凭据、安装程序或写入系统配置。
- 演示只要求登录 Zkee。两种系统视图用于评审交互，尚未验证真实的桌面应用安装、第三方配置或免官方登录兼容性。
- Zkee 图标取自本地项目，第三方图标许可见 `prototype/THIRD-PARTY.txt`，也包含在生成文件内。

## 修改和检查原型

修改 `prototype/` 或 `desktop/` 中的源文件后运行 `node build.mjs`，分别生成独立演示文件和原生应用页面。浏览器原型测试使用 Playwright 和本机 Chrome，运行 `node tests/prototype.cjs`。运行 `node tests/desktop-preview.cjs` 可用模拟数据检查实际客户端界面，并在 release 下生成预览。可用 `BROWSER_CHANNEL=msedge` 指定 Edge。
