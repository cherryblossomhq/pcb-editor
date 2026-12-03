<p align="center">
  <a href="https://www.trycherryblossom.com">
    <img src="public/logo.svg" width="88" height="88" alt="Cherry Blossom 标志：一朵五瓣樱花">
  </a>
</p>

<h1 align="center">Cherry Blossom</h1>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a>
</p>

<p align="center"><sub>本文译自英文 README，如有出入，以英文版为准。</sub></p>

<p align="center">
  <b>用 AI 设计 PCB——一款直接在浏览器中运行的开源编辑器。</b><br>
  把你想要的电路板描述给 Claude、ChatGPT、Cursor、Codex 或我们的 AI 助手 Sakura：它会选用真实器件，<br>
  画好原理图，完成 PCB 布局和布线，并自己检查一遍。<br>
  之后你可以手动接着改：支持导入 KiCad、Altium 和 EAGLE 设计，导出 Gerber、KiCad、Altium 和 STEP。
</p>

<p align="center">
  <img alt="许可证：AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-e0335e?style=flat-square">
  <img alt="TypeScript 严格模式" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black">
  <img alt="Vite 7" src="https://img.shields.io/badge/Vite-7-646cff?style=flat-square&logo=vite&logoColor=white">
  <img alt="5000+ 项测试" src="https://img.shields.io/badge/tests-5%2C000%2B-2f8a57?style=flat-square">
  <img alt="为你自己的 AI 提供 MCP 服务器" src="https://img.shields.io/badge/MCP-your%20own%20AI-8b5cf6?style=flat-square">
  <img alt="状态：早期" src="https://img.shields.io/badge/status-early-d69e2e?style=flat-square">
</p>

<p align="center">
  <a href="https://www.trycherryblossom.com/app"><b>打开在线版</b></a> ·
  <a href="https://www.trycherryblossom.com/docs/mcp"><b>接入你的 AI</b></a> ·
  <a href="https://www.trycherryblossom.com">trycherryblossom.com</a> ·
  <a href="https://github.com/cherryblossomhq/pcb-editor/issues">反馈 Bug</a>
</p>

<br>

<p align="center">
  <img src="docs/images/hero.jpg" alt="Cherry Blossom 编辑器以 3D 视图显示一块 ESP32 机器人控制板：绿色电路板上有 ESP32 DevKit、电机驱动、OLED 模块、接线端子和轻触开关，左侧是元件库，右侧是检查面板（Checks）" width="100%">
  <br>
  <sub>3D 视图中的 ESP32 机器人控制器示例：45 个元件，已完成布线和铺铜，检查面板中有一条去耦电容警告。</sub>
</p>

> [!NOTE]
> **这是 [trycherryblossom.com](https://www.trycherryblossom.com) 背后的编辑器，也是 AI 在其中做设计时所用的那套工具。** AI 对电路板执行的每一步操作，从查找器件到 PCB 布线，都是本仓库中的一个工具（[`src/ai`](src/ai)），与你的手动编辑运行在同一个文档模型上，遵守同样的规则。在线版负责接入 AI（通过 MCP 接入你自己的 AI 助手，或使用 Sakura），并提供账户、可共享和多人协同编辑的云端项目、版本历史、供应商器件数据以及 KiCad 的 3D 模型。本仓库中的全部内容，也就是完整的手动编辑器，都可以在本地运行，无需任何后端。

<p align="center">
  <a href="#用-ai-设计-pcb">用 AI 设计 PCB</a> ·
  <a href="#功能特性">功能特性</a> ·
  <a href="#功能一览">功能一览</a> ·
  <a href="#技术细节">技术细节</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#桌面应用测试版">桌面应用</a> ·
  <a href="#参与贡献">参与贡献</a> ·
  <a href="#许可证与致谢">许可证</a>
</p>

<br>

<table>
  <tr>
    <td width="25%" valign="top">
      <h3>🤖 为 AI 而生</h3>
      描述一块板子，AI 就会选用真实器件、连好原理图、完成 PCB 布局布线并运行检查；工具本身会拒绝任何短接网络的操作。每一步都是普通的编辑操作，你可以查看、修改或撤销。
    </td>
    <td width="25%" valign="top">
      <h3>📐 规范的图纸</h3>
      沿用 KiCad 的比例和 50 mil 栅格，支持命名模块、网络标签和电源端口。Tidy 一键把杂乱的图纸重绘成规范的工程图纸，且不改变任何连接关系。
    </td>
    <td width="25%" valign="top">
      <h3>⚡ 布线与检查</h3>
      懂得稳压器功率级的自动布局；支持网络类、按网络设置线宽和细间距器件扇出的自动布线器；带花焊盘连接的铺铜；下单前还有设计规则检查和电气规则检查。
    </td>
    <td width="25%" valign="top">
      <h3>📦 导入任意设计，导出生产文件</h3>
      可导入 KiCad、Altium Designer 或 EAGLE 设计。可将 Gerber、钻孔文件、BOM 和贴片坐标文件打包成一个 zip 导出，也可导出 JLCPCB 专用格式的文件，或导出给其他工具使用：KiCad、Altium、Circuit JSON 和 STEP。
    </td>
  </tr>
</table>

<br>

## 用 AI 设计 PCB

Cherry Blossom 是一款专为 AI 做设计而打造的编辑器，而不是在现成编辑器上硬加一个聊天框。原理图、PCB 和检查共用同一个强类型模型，AI 能执行的每个操作都是一个带硬性规则的工具：它不能把两个网络短接，不能让引脚脱离所在网络，也不能在不明说的情况下凭猜测定引脚。一旦 AI 这么做，工具就会拒绝并用一句话说明原因，AI 再换个方式重试。最终你拿到的是一个普通的项目：看得懂的原理图、可以继续编辑的 PCB，以及板厂直接能用的文件。

接入 AI 有两种方式：

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🔌 通过 MCP 接入你自己的 AI</h3>
      <b>Claude、ChatGPT、Claude Code、Codex、Cursor</b> 或任何 MCP 客户端，都可以通过在线版的 MCP 服务器，在你的项目上使用 Sakura 的全部工具。它用的是你已经付费的 AI 订阅，因此<b>所有套餐均可免费使用</b>，Free 套餐也不例外。
      <br><br>
      它的修改会像协作者的编辑一样，实时出现在所有打开了该项目的编辑器标签页中，你可以看着板子一步步成形。
      <br><br>
      <a href="https://www.trycherryblossom.com/docs/mcp"><b>配置指南 →</b></a>
    </td>
    <td width="50%" valign="top">
      <h3>🌸 Sakura：编辑器内置的 AI 助手</h3>
      无需安装或连接任何东西：打开项目直接提问即可。Sakura 会上网搜索、阅读数据手册，用供应商数据创建库里没有的器件，连线并整理原理图，完成布局布线，运行检查，并在汇报之前亲自检查自己的成果。
      <br><br>
      保持 <b>Agent</b> 模式让它动手设计，或切换到 <b>Ask</b> 模式让它只读取并回答。可以附上草图、数据手册 PDF 或 BOM，并选择 Claude 或 GPT，也可以交给 Auto 自动选择。
      <br><br>
      它做的每处修改都能像你自己的修改一样撤销，聊天记录随项目保存。<b>Pro</b> 及以上套餐提供。
      <br><br>
      <a href="https://www.trycherryblossom.com/app"><b>打开应用 →</b></a>
    </td>
  </tr>
</table>

### 一分钟接入你的 AI

**Claude Code、Codex 和 Cursor：** [Cherry Blossom 插件](https://github.com/cherryblossomhq/skills)会添加 MCP 服务器，以及一个技能（skill），让你的智能体先阅读 Cherry Blossom 的设计指南。

```bash
# Claude Code：安装后在 Claude Code 中运行 /mcp 登录
claude plugin marketplace add cherryblossomhq/skills
claude plugin install cherryblossom@cherryblossom

# Codex：会在浏览器中打开登录页面
codex plugin marketplace add cherryblossomhq/skills
codex plugin add cherryblossom@cherryblossom

# Cursor：然后执行 Developer: Reload Window，并在 Cursor 的 MCP 设置中登录
git clone https://github.com/cherryblossomhq/skills ~/.cursor/plugins/local/cherryblossom
```

**Claude、ChatGPT 及其他 MCP 客户端：** 将下面的 URL 添加为自定义连接器（远程 MCP 服务器，Streamable HTTP，OAuth 登录）。你的 AI 助手会打开 Cherry Blossom 的登录页面，登录并授权即可，无需创建或粘贴任何 API 密钥。

```text
https://www.trycherryblossom.com/api/mcp
```

[配置指南](https://www.trycherryblossom.com/docs/mcp)中有各个客户端的详细步骤。然后这样提问：

> 新建一个 Cherry Blossom 项目，做一个 555 LED 闪烁电路，完成 PCB 布局和布线，再检查一遍。

> 导出我那个 LED 闪烁电路的 Gerber 文件。

### AI 能做什么

- **从一句话开始。** 创建项目，按参数值、封装或料号查找真实器件，阅读数据手册；库里没有的器件就用供应商数据创建，其引脚和封装焊盘会与供应商的数据逐一核对（`find_part`、`search_parts`、`read_datasheet`、`create_part`）。
- **绘制原理图。** 放置器件、连接引脚并为网络命名，把电路编组为模块，再把图纸整理成工程师一看就懂的样子，支持层次原理图（`add_component`、`connect`、`group_parts`、`tidy_schematic`）。
- **完成 PCB 布局和布线。** 设置板框和叠层，按功能摆放器件（每个去耦电容都放在它所服务的引脚旁），按电流确定线宽，自动布线，铺地，并在关键位置手动画线（`set_board`、`layout_pcb`、`set_net_width`、`route_pcb`、`set_pour`、`draw_trace`）。
- **自己检查自己的成果。** 运行设计规则检查和电气规则检查，并用 `look` 查看原理图或 PCB：一张图片，外加背后的数据（重叠、穿过符号的导线、未连接的引脚、超出板外的器件、未布通的连接），从而在汇报前把看到的问题修好。
- **保存与回退。** 大改之前先命名保存一个版本，改坏了随时恢复（`save_version`、`restore_version`）。
- **把文件交到你手上。** 生产文件、BOM 和贴片坐标文件、带 3D 模型的 KiCad 或 Altium 工程、STEP 模型或项目文件，以下载链接的形式提供（`export_files`，通过 MCP）。

### 为什么板子能做对

- **网络连接不容破坏。** 每次工具调用都会与网表比对。如果某次编辑会把两个没人要求相连的网络连到一起，或让某个引脚悬空，就会被拒绝，并指明涉及的引脚和网络，且不做任何改动（[`src/model/merges.ts`](src/model/merges.ts)）。
- **用真实器件，而不是凭记忆。** 只要供应商有这个器件，就使用供应商数据；凭记忆创建的器件会被标记为未验证，检查结果中也会注明。
- **它看得见自己做了什么。** `look` 会按你看到的样子绘制原理图或 PCB，检查结果则精确指出每个问题所在的器件、引脚和位置。
- **所有 AI 共用一份设计指南。** Sakura 的提示词（[`src/ai/designGuide.ts`](src/ai/designGuide.ts)）和 MCP 服务器交给你的 AI 助手的指南（`read_guide`）讲的是同一套规则：如何给电路分组、如何给芯片加去耦、如何把模块连得清晰易读、如何布线。因此你自己的 AI 助手和 Sakura 遵循同样的设计规则。
- **AI 的编辑就是你的编辑。** 与你的手动编辑使用同一个文档模型、遵守同样的规则。Sakura 的每一步都在你的撤销栈里；你自己的 AI 助手的修改则像协作者一样实时同步，并会在大改之前保存一个可以回退的版本。AI 做出来的东西，从来不是只能全盘接受或整个丢弃的黑盒。

Sakura 的工具、智能体循环和设计指南都在本仓库中（[`src/ai`](src/ai)），在浏览器里运行；它们调用的模型、MCP 服务器和供应商数据则由在线版提供。本地构建没有登录会话，因此其 Sakura 面板会提示你去在线版登录，而不会发起任何调用。

## 功能特性

以下截图均为本仓库中的编辑器运行自带示例的实际效果。

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/schematic.jpg" alt="ESP32 机器人控制器的原理图，在米色图纸上分为 POWER、MCU、MOTOR DRIVER、LINE SENSORS、ENCODERS、OLED、BUTTONS 和 RECEIVER 几个模块，元件库和属性检查器（Inspector）处于打开状态" width="100%">
      <br>
      <sub>分好模块的原理图，经典的米色 EDA 图纸。</sub>
      <h3>原理图就该有原理图的样子</h3>
      正交导线、在相邻引脚上整齐并排的网络标签、连接点，移动器件时导线像橡皮筋一样跟着走。把器件编组为命名模块（<code>⌘G</code>），模块边框会随之移动。
      <br><br>
      <b>Tidy</b>（<code>T</code>）按信号流向重新排布整张图纸：电源输入、稳压、主控，再到与主控通信的外设。<b>Clean up</b> 会先根据连线关系把零散器件归入模块。两者都只占一步撤销，并且都会逐个引脚与网表核对。
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/pcb.jpg" alt="Node-328 LED 灯条的 PCB：ATmega328P、74HC595、LM7805 和一排 LED，顶层铜（红）和底层铜（蓝）已布线，带地铺铜和缝合过孔" width="100%">
      <br>
      <sub>双层板，已布线并铺铜，位号都避开了焊盘。</sub>
      <h3>繁琐的布局工作交给它</h3>
      自动布局会把每个去耦电容放在它所服务的引脚旁，把稳压器的电容、电感和反馈分压电阻放在对应引脚处。自动布线器在所有铜层上运行 A* 算法，支持过孔、按网络区分的间距、KiCad 的孔间距规则和按网络设置的线宽；能对 BGA 扇出，保持电源平面完整，对挡住未布通连接的走线拆线重布，并保留你手动布好的铜。它在 Web Worker 中运行，边布边统计剩余连接数，即使是高密度板，编辑器也不会卡死。
      <br><br>
      交互式布线支持 45° 转角、圆弧和过孔，拖动线段和拐角即可调整走线；最多 32 层铜，支持盲孔和埋孔、底面器件、任意板框形状、安装孔、使用 KiCad 自带字体的文字、尺寸标注，以及带热焊盘辐条和缝合过孔的铺铜和覆铜区。
      <br><br>
      当前工作层显示在最前，其他层可以淡化、变暗或隐藏（<code>⇧S</code>），铺铜可以显示为填充、轮廓或关闭。在走线、焊盘和丝印重叠处双击，就能像 Altium 那样从列表中选中你想要的对象。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/3d.jpg" alt="Node-328 LED 灯条的 3D 视图：绿色电路板上有镀金焊盘、金属化孔、丝印和安装孔，下方是带毫米刻度的深色网格，并提示其 13 个元件的模型无法在此显示，因此只显示焊盘" width="100%">
      <br>
      <sub>在这里，元件没有模型时只显示焊盘；在线版会显示 KiCad 的 3D 模型。</sub>
      <h3>投产之前，先看成品</h3>
      以 3D 方式显示电路板：光亮的阻焊层、金属化孔、盖油或开窗的过孔，表面处理、阻焊颜色和丝印颜色都可自选。元件只用真实模型绘制，绝不凭空捏造外形。
      <br><br>
      可以把各层分离展开查看叠层，单独显示某一层，或追踪一个网络穿过的每一层。
      <br><br>
      可以为任意元件拖入模型（STEP、OBJ、WRL、STL 或 GLB）。STEP 文件由 OpenCascade 在 Web Worker 中解析，数据不会离开你的电脑。在线版还能显示 KiCad 的 3D 库和供应商提供的模型。
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/checks.jpg" alt="ESP32 机器人控制器的 PCB，检查面板（Checks）已打开，显示一条警告：C4 距 U2 第 24 脚（VM1）7.1 mm，建议小于 3 mm" width="100%">
      <br>
      <sub>去耦电容离它所服务的引脚太远：被检查出来并直接定位。</sub>
      <h3>懂电子的检查</h3>
      设计规则检查（DRC）涵盖线宽、间距、钻孔、焊环、孔到孔间距、铜到板边距离、盘中孔以及丝印压焊盘。选择 JLCPCB、PCBWay 或 OSH Park，一键即可把该板厂的叠层和工艺极限写入板子和规则，让检查按这家板厂的实际工艺能力来要求你的板子。
      <br><br>
      还有电气规则检查（ERC）：LED 没有串联限流电阻、两脚器件自身短路、某个网络标签没有其他引脚与之相连。点击一条结果即可选中出问题的对象，误报也可以永久忽略。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/export.jpg" alt="在 ESP32 机器人控制器上打开的导出对话框（Export）：格式分为 Manufacturing、Other tools、Mechanical 和 Project 几组，选中了 Fabrication files，列出其 zip 包含的内容，并提示检查已通过：无 DRC 错误，无未布通连接" width="100%">
      <br>
      <sub>板厂、贴片厂或其他工具需要的一切，以及板子还缺什么，下载前一目了然。</sub>
      <h3>导出到哪里都行</h3>
      包含铺铜、阻焊层和锡膏层的 RS-274X Gerber 文件，含槽孔的 Excellon 钻孔文件，BOM、贴片坐标文件和生产说明，统一打包为 zip。JLCPCB 专用格式的文件：Gerber、按 LCSC 料号整理的 BOM，以及每个元件都按 JLCPCB 封装方向旋转好的 CPL 坐标文件。保留规则和网络类的 KiCad 9 工程、Altium Designer 工程（beta），两者都附带元件的 3D 模型；面向 tscircuit 的 Circuit JSON；以及供机械 CAD 使用的整板 STEP 装配体。导出对话框会说明每个文件包含什么、板子投产前还缺什么；在线版还能把板子直接发送到 PCBWay 或 OSH Park，在对方网站下单。
      <br><br>
      <b>导入 KiCad、Altium 和 EAGLE。</b>一个导入（Import）菜单即可打开 KiCad 工程、PCB 或原理图（KiCad 6 及以上版本，以及 KiCad 4 和 5 的原理图）、Altium Designer 工程、PCB 或原理图，或者 EAGLE 的 PCB 和原理图，连同其中的图纸、总线、覆铜区、网络类和规则一并导入。编辑器暂时还无法承载的内容会在报告中逐项列出，绝不会悄悄丢弃。
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/dashboard.jpg" alt="项目面板：Import、Import KiCad 和 New project 按钮，一个空白项目和五个以预览图显示的示例板：ESP32 robot controller、Node-328 LED bar、555 LED blinker、3.3 V supply 和 ATmega328P minimal" width="100%">
      <br>
      <sub>五个已布线的示例可作为起点，每次打开的都是你自己的副本。</sub>
      <h3>你的项目，就在你的浏览器里</h3>
      项目在你编辑时自动保存在浏览器中，也可以下载为一个带版本号的单一文件，在任何地方打开。旧版文件打开时会自动迁移；来自更新版本的文件会被拒绝打开，而不会被损坏。
      <br><br>
      在两个标签页中打开同一个项目，彼此都能看到对方的编辑、光标和选中对象，撤销只会撤回你自己的操作：这正是在线版多人实时协作所用的同一套机制。
      <br><br>
      面板像 VS Code 那样以标签页的形式停靠在右侧：属性（Inspect）、元件（Parts）、规则检查（Rule checks）和版本历史（Version history），可以并排或堆叠。支持浅色和深色主题，首次打开项目时有新手提示，指向元件（Parts）、连线工具和 Sakura，每个工具都有快捷键（按 <code>?</code> 查看全部），每次修改都可撤销。
    </td>
  </tr>
</table>

<br>

## 功能一览

<table>
  <tr>
    <td width="33%" valign="top">
      <h4>🧰 元件</h4>
      内置基础元件：电阻、电容（陶瓷、电解、钽）、电感、电位器、晶振、二极管、LED、三极管（BJT）和 MOSFET、电源和地端口、电池座和纽扣电池座、开关、继电器和蜂鸣器。
      <br><br>
      其他元件都作为项目自身的器件存在：从 KiCad 的符号、封装和 3D 模型导入，或在器件编辑器中自己绘制。搜索能识别参数值和封装：输入 <code>10k 0603</code> 就会放置一个 10k 0603 电阻。
    </td>
    <td width="33%" valign="top">
      <h4>✏️ 原理图</h4>
      导线 · 网络标签 · 全局标签和端口 · 电源和地端口 · 连接点 · 未连接标志 · 模块 · 层次原理图（图纸符号采用 Altium 的画法）· 带边框、分区和自动填写标题栏的图纸 · 总线 · 变体 · 用于标题和注释的文字、线条、箭头、多边形和矩形 · 复制、粘贴和创建副本 · Tidy · Clean up · 旋转、翻转和拖动时保持网络连接不变。
      <h4>🟥 PCB</h4>
      自动布局 · 重新紧凑排布 · 全层自动布线 · BGA 扇出 · 交互式布线 · 走线整形 · 圆弧 · 过孔 · 最多 32 层铜 · 网络类 · 按网络设置线宽 · 铺铜和覆铜区 · 禁布区 · 热焊盘辐条 · 缝合过孔 · 锁定元件和铜 · 任意板框、板内挖空、安装孔 · 尺寸标注 · 参考图片 · 其他层显示、变暗或隐藏 · 重叠处的选择列表 · 位号移动、隐藏或复位 · 叠层、铜厚、表面处理、阻焊和丝印颜色 · JLCPCB、PCBWay 和 OSH Park 工艺预设 · 以 mm 或 mil 为单位的设计规则 · 分层爆炸 3D 视图。
    </td>
    <td width="33%" valign="top">
      <h4>📤 导出</h4>
      Gerber RS-274X · Excellon 钻孔文件 · BOM CSV · 贴片坐标 CSV · 生产说明 · JLCPCB 格式的 BOM 和 CPL · 带 3D 模型的 KiCad 9 工程 · 带 3D 模型的 Altium Designer 工程（beta）· Circuit JSON · STEP AP214 装配体 · 从 3D 视图导出 PNG · 项目文件。
      <h4>⌨️ 快捷键</h4>
      原理图：<code>W</code> 导线 · <code>L</code> 标签 · <code>B</code> 模块 · <code>R</code> 旋转 · <code>T</code> Tidy 整理 · <code>⌘G</code> 编组。<br>
      PCB：<code>W</code> 布线 · <code>V</code> 过孔 · <code>L</code> 切换层 · <code>F</code> 翻面 · <code>⇧S</code> 其他层显示。<br>
      通用：<code>⌘Z</code> 撤销 · <code>⌃L</code> Sakura · <code>⌘B</code> 图纸 · <code>?</code> 全部快捷键。
    </td>
  </tr>
</table>

<br>

## 技术细节

- **自有的文档模型。** 强类型的 ECAD 项目，由纯函数进行编辑，从你绘制的内容到屏幕显示之间没有任何编译步骤。连接关系、检查和导出都读取同一个模型。
- **网络连接不容破坏。** 每次移动、旋转、粘贴、拖动和 Tidy 都会与网表核对；会短接两个网络或让引脚脱离网络的编辑会被拒绝，并用一句话说明原因，且不做任何改动。
- **该快的地方够快。** 空间索引、带缓存的分析；自动布线器、Tidy 和 STEP 解析都在 Web Worker 中运行；3D 视图以及 KiCad、Altium 和 EAGLE 转换器只在你需要时才加载。
- **真正的文件格式。** 带版本号，读取时自动迁移，能容忍不认识的字段，而且这些字段保存后依然保留。
- **编辑以变更的形式传递。** 每次编辑都会被记录为针对项目条目的一组变更（`host/project-changes.ts`），每个打开的副本都以完全相同的方式应用，因此两个人（或两个标签页）可以同时编辑一个项目，而不会互相覆盖。
- **免费工具背后的引擎。** trycherryblossom.com 上无需登录的免费工具——[KiCad 查看器](https://www.trycherryblossom.com/tools/kicad-viewer)、[PCB 设计检查器](https://www.trycherryblossom.com/tools/pcb-design-checker)、[BOM 生成器](https://www.trycherryblossom.com/tools/bom-generator)、[自动布线器](https://www.trycherryblossom.com/tools/pcb-autorouter)和 [KiCad 转 Altium 转换器](https://www.trycherryblossom.com/tools/kicad-to-altium-converter)——都在访问者的浏览器中运行本编辑器的导入、检查、布线和导出功能（[`src/freetools.ts`](src/freetools.ts)）；板子数据从不离开本机。
- **经过严格测试。** 超过 5000 个单元测试，包括：对随机图纸施加随机编辑的模糊测试；经 Circuit JSON 和 KiCad 的往返转换测试；导出的 STEP 和 KiCad 文件回读校验；Altium 和 EAGLE 设计的导入比对；以及语料库测试——指定一份本地副本后，会导入约 1500 块开源 KiCad 板（`npm run test:corpus`）。此外还有一套 Playwright 测试，在真实浏览器中驱动编辑器。

## 快速开始

需要 **Node 24**（见 [`.nvmrc`](.nvmrc)）。

```bash
git clone https://github.com/cherryblossomhq/pcb-editor
cd pcb-editor
npm install
npm run dev          # http://localhost:5173
```

无需环境变量，无需 API 密钥，也无需部署任何服务。

```bash
npm run check        # 类型检查、单元测试和生产构建
npm run test:e2e     # 浏览器测试（首次运行前先执行一次 npm run test:e2e:install）
npm run build        # 在 dist/ 中生成静态站点
```

构建产物是一个静态单页应用：`dist/` 可以托管在任何地方，只需让所有路径都回退到 `index.html`，这样项目链接（`/p/<id>`）就能直接打开。

新贡献者和 AI 智能体：请从 [`AGENTS.md`](AGENTS.md) 开始。其中介绍了架构、文件格式、Tidy 和布线器的工作原理，以及各种容易踩坑的地方。

> [!IMPORTANT]
> **早期阶段。** 原理图和 PCB 编辑器已经能完整走通全流程，示例也能一路做到 Gerber，但仍会有不完善之处和破坏性变更。对于高密度板，自动布线器可能会把最后几条连接留给你手动完成；目前也还不支持仿真。提交 issue 时请附上复现步骤和浏览器信息，方便的话再附上项目文件。

## 桌面应用（测试版）

[`desktop/`](desktop) 把编辑器做成了 macOS、Windows 和 Linux 上的桌面应用，基于 Electron：

- **离线可用。** 项目就是文件夹里的文件（默认 `~/Documents/Cherry Blossom`），使用编辑器自己的项目文件格式。
- **用你自己的 AI。** 应用会在你的电脑上运行一个 MCP 服务器，Claude Code、Claude Desktop、Cursor 或任何 MCP 客户端都能在你的项目上使用 Sakura 的工具，修改会实时显示在应用里。各客户端的设置见 **Help > Connect Your AI**。

安装包附在 [Releases](https://github.com/cherryblossomhq/pcb-editor/releases) 中。它们暂未签名：macOS 首次打开时需要在「系统设置 > 隐私与安全性 > 仍要打开」中允许一次。自己构建：

```bash
npm install          # 在仓库根目录
cd desktop && npm install
npm start            # 构建并打开应用
npm run dist         # 在 desktop/release/ 中生成本系统的安装包
```

详见 [`desktop/README.md`](desktop/README.md)。

## 参与贡献

**我们目前暂不接受 pull request。** 项目还处于早期，架构仍在频繁变动；你花大量时间做的 PR 可能迟迟得不到审阅，或者因为与我们正在重写的部分冲突而被关闭。与其让你白白浪费一个晚上，不如我们先把话说在前面。

Bug 报告非常有用：欢迎[提交 issue](https://github.com/cherryblossomhq/pcb-editor/issues)。发现了安全问题？请不要公开提交，直接联系维护者。

---

## 许可证与致谢

[AGPL-3.0-or-later](LICENSE)。你可以商用、修改、再分发，也可以基于它创业。唯一的义务是：如果你分发修改后的版本，或将其作为网络服务供他人使用，那么这些用户有权按同一许可证获得你这个版本的完整源代码。

用本编辑器设计电路板（包括你拿去销售的板子）不附带任何义务。该许可证约束的是编辑器的源代码，而不是你的电路。

第三方组件沿用各自的许可证，详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。“Cherry Blossom” 名称和樱花标志是商标，不在授权范围内；fork 时请更换名称和品牌标识。

<sub>KiCad、Altium、EAGLE、JLCPCB、PCBWay、OSH Park 及其他产品名称均为其各自所有者的商标。Cherry Blossom 是独立项目，与上述公司没有关联，也未获得其认可；文中提及这些名称仅用于说明兼容的工作流程和文件格式。</sub>

<p align="center">
  <a href="https://www.trycherryblossom.com"><img src="public/logo.svg" width="28" alt="Cherry Blossom"></a><br>
  <sub>用 🌸 为硬件社区打造。</sub>
</p>

## Star 历史

[![Star 历史图表](https://api.star-history.com/svg?repos=cherryblossomhq/pcb-editor&type=Date)](https://www.star-history.com/#cherryblossomhq/pcb-editor&Date)
