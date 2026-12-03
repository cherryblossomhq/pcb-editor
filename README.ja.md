<p align="center">
  <a href="https://www.trycherryblossom.com">
    <img src="public/logo.svg" width="88" height="88" alt="Cherry Blossom のロゴ: 五枚の花びらの桜">
  </a>
</p>

<h1 align="center">Cherry Blossom</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <b>日本語</b> · <a href="README.ko.md">한국어</a>
</p>

<p align="center"><sub>この README は英語版を翻訳したものです。内容に相違がある場合は英語版が優先されます。</sub></p>

<p align="center">
  <b>ブラウザで動くオープンソースのエディタで、AI と一緒にプリント基板を設計。</b><br>
  Claude、ChatGPT、Cursor、Codex、または Cherry Blossom のコパイロット Sakura に作りたい基板を伝えれば、実在する部品を選び、<br>
  回路図を描き、基板のレイアウトと配線を行い、自分の仕事をチェックするところまでこなします。<br>
  その先は手作業で仕上げられます。KiCad、Altium、EAGLE のデータを読み込み、ガーバーデータ、KiCad、Altium、STEP で書き出せます。
</p>

<p align="center">
  <img alt="ライセンス: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-e0335e?style=flat-square">
  <img alt="TypeScript（strict）" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black">
  <img alt="Vite 7" src="https://img.shields.io/badge/Vite-7-646cff?style=flat-square&logo=vite&logoColor=white">
  <img alt="5,000 件以上のテスト" src="https://img.shields.io/badge/tests-5%2C000%2B-2f8a57?style=flat-square">
  <img alt="お手持ちの AI 向け MCP サーバー" src="https://img.shields.io/badge/MCP-your%20own%20AI-8b5cf6?style=flat-square">
  <img alt="ステータス: 開発初期" src="https://img.shields.io/badge/status-early-d69e2e?style=flat-square">
</p>

<p align="center">
  <a href="https://www.trycherryblossom.com/app"><b>ホスト版アプリを開く</b></a> ·
  <a href="https://www.trycherryblossom.com/docs/mcp"><b>AI を接続する</b></a> ·
  <a href="https://www.trycherryblossom.com">trycherryblossom.com</a> ·
  <a href="https://github.com/cherryblossomhq/pcb-editor/issues">バグを報告</a>
</p>

<br>

<p align="center">
  <img src="docs/images/hero.jpg" alt="ESP32 ロボットコントローラを 3D 表示した Cherry Blossom エディタ。緑の基板上に ESP32 DevKit、モータードライバ、OLED モジュール、ネジ式端子台、タクトスイッチが並び、左に部品ライブラリ、右にチェックパネルが開いている" width="100%">
  <br>
  <sub>3D ビューで見た ESP32 ロボットコントローラのサンプル。部品数 45、配線とベタ済みで、チェックにはパスコンに関する警告が 1 件。</sub>
</p>

> [!NOTE]
> **これは [trycherryblossom.com](https://www.trycherryblossom.com) を支えるエディタであり、AI がその中で設計に使うツール群です。**
> 部品探しから基板の配線まで、AI が基板に対して行う操作はすべてこのリポジトリ内のツール
> （[`src/ai`](src/ai)）で、あなた自身の編集と同じドキュメントモデル上で動き、同じルールに従います。
> ホスト版アプリは AI（MCP 経由のお手持ちのアシスタント、または Sakura）を接続し、
> アカウント、共有して共同編集できるクラウド上のプロジェクト、バージョン履歴、
> サプライヤーの部品データ、KiCad の 3D モデルを提供します。このリポジトリに含まれるもの、
> つまり手作業で使うエディタ全体は、バックエンドなしでローカルで動作します。

<p align="center">
  <a href="#ai-で基板を設計する">AI で基板を設計する</a> ·
  <a href="#主な機能">主な機能</a> ·
  <a href="#機能一覧">機能一覧</a> ·
  <a href="#内部の仕組み">内部の仕組み</a> ·
  <a href="#クイックスタート">クイックスタート</a> ·
  <a href="#デスクトップアプリベータ">デスクトップアプリ</a> ·
  <a href="#コントリビューション">コントリビューション</a> ·
  <a href="#ライセンスとクレジット">ライセンス</a>
</p>

<br>

<table>
  <tr>
    <td width="25%" valign="top">
      <h3>🤖 AI のための設計</h3>
      基板の内容を伝えれば、AI が実在する部品を選び、回路図を結線し、基板の部品配置と配線を行い、チェックを実行します。ネットをショートさせる操作はツールが拒否します。各ステップは普通の編集操作なので、確認も変更も取り消しも自由です。
    </td>
    <td width="25%" valign="top">
      <h3>📐 図面らしい回路図</h3>
      50 mil グリッド上に KiCad と同じプロポーション、名前付きブロック、ネットラベル、電源シンボル。散らかったシートも Tidy ならキー 1 つで、接続を一切変えずに整った図面へ描き直します。
    </td>
    <td width="25%" valign="top">
      <h3>⚡ 配線もチェックも</h3>
      レギュレータの電源段を理解した部品配置、ネットクラス・ネットごとの配線幅・ファインピッチ部品からの引き出しに対応した自動配線、サーマル付きのベタ、そして発注前の DRC と ERC。
    </td>
    <td width="25%" valign="top">
      <h3>📦 どんな設計も読み込み、製造データを出力</h3>
      KiCad、Altium Designer、EAGLE の設計を読み込めます。ガーバー、ドリル、BOM、実装座標データを 1 つの zip にまとめて、または JLCPCB 専用の形式で書き出せるほか、KiCad、Altium、Circuit JSON、STEP として他のツールにも渡せます。
    </td>
  </tr>
</table>

<br>

## AI で基板を設計する

Cherry Blossom は、既存のエディタにチャット欄を後付けしたものではなく、AI が設計するために
作られたエディタです。回路図、基板、チェックは型付けされた 1 つのモデルで表現され、AI が行える
操作はすべて、破ることのできないルールを持つツールです。2 つのネットをショートさせることも、
ピンを切り離すことも、断りなくピン配置を推測することもできません。そうしようとすればツールが
理由を一文で示して拒否し、AI はやり直します。手元に残るのはごく普通のプロジェクトです。
読める回路図、編集できる基板、そして基板メーカーがそのまま受け付ける製造データ。

AI の使い方は 2 通りあります。

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🔌 お手持ちの AI を MCP 経由で</h3>
      <b>Claude、ChatGPT、Claude Code、Codex、Cursor</b> をはじめ、あらゆる MCP クライアントから、ホスト版アプリの MCP サーバーを通じて、あなたのプロジェクト上で Sakura のツールを使えます。すでに契約している AI のサブスクリプションで動くため、Free を含む<b>すべてのプランで無料</b>です。
      <br><br>
      その編集は、共同編集者の編集と同じように、プロジェクトを開いているエディタのタブにリアルタイムで反映されます。基板ができあがっていく様子をそのまま見守れます。
      <br><br>
      <a href="https://www.trycherryblossom.com/docs/mcp"><b>セットアップガイド →</b></a>
    </td>
    <td width="50%" valign="top">
      <h3>🌸 エディタ内蔵のコパイロット Sakura</h3>
      インストールも接続も不要。プロジェクトを開いて頼むだけです。Sakura は Web を検索してデータシートを読み、ライブラリにない部品はサプライヤーのデータから作成し、シートを結線して整え、基板の部品配置と配線を行い、チェックを実行し、報告する前に自分の仕事を目で見て確かめます。
      <br><br>
      <b>Agent</b> モードのままなら設計を進め、<b>Ask</b> モードに切り替えれば読むだけで答えます。手描きのスケッチやデータシートの PDF、BOM を添付でき、モデルは Claude か GPT を選ぶか、Auto に任せられます。
      <br><br>
      Sakura による変更はすべて、自分の編集と同じように元に戻せます。チャットはプロジェクトごとに保存されます。<b>Pro</b> プラン以上で利用できます。
      <br><br>
      <a href="https://www.trycherryblossom.com/app"><b>アプリを開く →</b></a>
    </td>
  </tr>
</table>

### 1 分で AI を接続

**Claude Code、Codex、Cursor の場合:** [Cherry Blossom プラグイン](https://github.com/cherryblossomhq/skills)
が、MCP サーバーと、エージェントに最初に Cherry Blossom の設計ガイドを読ませるスキルを追加します。

```bash
# Claude Code: インストール後、Claude Code で /mcp を実行してサインイン
claude plugin marketplace add cherryblossomhq/skills
claude plugin install cherryblossom@cherryblossom

# Codex: ブラウザでサインイン画面が開きます
codex plugin marketplace add cherryblossomhq/skills
codex plugin add cherryblossom@cherryblossom

# Cursor: その後 Developer: Reload Window を実行し、Cursor の MCP 設定からサインイン
git clone https://github.com/cherryblossomhq/skills ~/.cursor/plugins/local/cherryblossom
```

**Claude、ChatGPT、その他の MCP クライアントの場合:** この URL をカスタムコネクタ
（リモート MCP サーバー、Streamable HTTP、OAuth によるサインイン）として追加してください。
アシスタントが Cherry Blossom のサインイン画面を開くので、サインインして許可します。
API キーの発行や貼り付けは不要です。

```text
https://www.trycherryblossom.com/api/mcp
```

クライアントごとの手順は[セットアップガイド](https://www.trycherryblossom.com/docs/mcp)に
まとめてあります。あとは次のように頼むだけです。

> 555 を使った LED 点滅回路の Cherry Blossom プロジェクトを新しく作って、基板のレイアウトと配線をして、チェックまでしてください。

> LED 点滅回路のガーバーデータを書き出してください。

### AI にできること

- **一文から始める。** プロジェクトを作成し、値・パッケージ・型番で実在する部品を探して
  データシートを読み、ライブラリにない部品はサプライヤーのデータから作成します。ピンと
  ランドパターンはサプライヤーのデータと照合済みです（`find_part`、`search_parts`、
  `read_datasheet`、`create_part`）。
- **回路図を描く。** 部品を配置し、ピンを結線してネットに名前を付け、回路をブロックにまとめ、
  階層シートをまたいで、エンジニアが読める図面へとシートを整えます（`add_component`、
  `connect`、`group_parts`、`tidy_schematic`）。
- **基板をレイアウトして配線する。** 基板外形と層構成を設定し、役割に応じて部品を配置し
  （パスコンはそれぞれ受け持つピンのそばに）、電流に見合った配線幅を決め、自動配線し、
  GND をベタで埋め、要所では配線を手で引きます（`set_board`、`layout_pcb`、`set_net_width`、
  `route_pcb`、`set_pour`、`draw_trace`）。
- **自分の仕事をチェックする。** DRC と ERC を実行し、`look` で回路図や基板を確認します。
  画像とその裏付けとなる数値（重なり、シンボルを横切るワイヤー、未接続のピン、基板から
  はみ出した部品、未配線の接続）が得られるので、報告する前に見つけた問題を直します。
- **保存して戻る。** 大きな変更の前にバージョンに名前を付けて保存し、うまくいかなければ
  復元します（`save_version`、`restore_version`）。
- **ファイルを渡す。** 製造データ、BOM と実装座標データ、3D モデル付きの KiCad または
  Altium プロジェクト、STEP モデル、プロジェクトファイルを、ダウンロードリンクとして
  渡します（MCP 経由の `export_files`）。

### 正しい基板ができる理由

- **ネットは不可侵。** ツールの呼び出しはすべてネットリストと照合されます。誰も頼んでいない
  2 つのネットをつないでしまう編集や、ピンを浮かせてしまう編集は、該当するピンとネットを
  示して拒否され、何も変更されません（[`src/model/merges.ts`](src/model/merges.ts)）。
- **記憶ではなく実在の部品。** サプライヤーが扱っている部品はそのデータから作られます。
  記憶をもとに作った部品は未検証として扱われ、チェックでもそのことが示されます。
- **作ったものを自分の目で見る。** `look` はシートや基板をあなたが見ているとおりに描画し、
  チェックは問題ごとに部品、ピン、場所を指し示します。
- **すべての AI に共通の設計ガイド。** Sakura のプロンプト
  （[`src/ai/designGuide.ts`](src/ai/designGuide.ts)）と、MCP サーバーがアシスタントに渡すガイド
  （`read_guide`）は、同じルールを教えています。回路のまとめ方、
  IC へのパスコンの入れ方、読む人が追えるブロックの結線、基板の配線方法が書かれており、
  お手持ちのアシスタントも Sakura と同じルールで設計します。
- **AI の編集はあなたの編集。** あなた自身の編集と同じドキュメントモデル、同じルールで動きます。
  Sakura の操作は取り消し履歴に積まれ、お手持ちのアシスタントの編集は共同編集者のように
  リアルタイムで反映されます。大きな変更の前にはバージョンを保存するので、そこへ戻れます。
  AI が作るものは、丸ごと受け入れるか捨てるかしかないブラックボックスではありません。

Sakura のツール、エージェントループ、設計ガイドはこのリポジトリ（[`src/ai`](src/ai)）にあり、
ブラウザで動きます。それらが呼び出すモデル、MCP サーバー、サプライヤーデータはホスト版アプリの
ものです。ローカルビルドにはセッションがないため、Sakura パネルは何も呼び出さず、代わりに
ホスト版アプリでのサインインを案内します。

## 主な機能

ここに載せたスクリーンショットはすべて、このリポジトリから動かしたエディタで、同梱のサンプルを開いたものです。

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/schematic.jpg" alt="ESP32 ロボットコントローラの回路図。クリーム色のシート上で POWER、MCU、MOTOR DRIVER、LINE SENSORS、ENCODERS、OLED、BUTTONS、RECEIVER の各ブロックにまとめられ、部品ライブラリとインスペクタが開いている" width="100%">
      <br>
      <sub>ブロックごとにまとめた回路図。EDA でおなじみのクリーム色のシート。</sub>
      <h3>回路図として読める回路図</h3>
      直交するワイヤー、隣り合うピンに整然と並ぶネットラベル、ジャンクション、動かすとワイヤーがゴムのように追従する部品。部品を名前付きブロックにまとめれば（<code>⌘G</code>）、枠も部品に合わせて動きます。
      <br><br>
      <b>Tidy</b>（<code>T</code>）は、電源入力、レギュレータ、コントローラ、その通信先という信号の流れに沿ってシートを配置し直します。<b>Clean up</b> は、まずバラバラの部品を結線にもとづいてブロックにまとめます。どちらも 1 回で元に戻せる 1 つの操作で、ネットリストとピン単位で照合されます。
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/pcb.jpg" alt="Node-328 LED バーの基板。ATmega328P、74HC595、LM7805 と一列に並んだ LED が、赤の表面銅箔と青の裏面銅箔で配線され、GND ベタとスティッチングビアが入っている" width="100%">
      <br>
      <sub>2 層基板。配線とベタ済みで、リファレンスはパッドにかからない位置に配置。</sub>
      <h3>面倒な作業を引き受けるレイアウト</h3>
      自動配置は、各パスコンを受け持つピンのそばに置き、レギュレータの入出力コンデンサ、インダクタ、帰還用の分圧抵抗をそのピンのそばに配置します。自動配線はすべての銅箔層で A* 探索を行い、ビア、ネットを考慮したクリアランス、KiCad の穴クリアランス、ネットごとの配線幅に対応します。BGA のファンアウト、電源プレーンを分断しない配線、未配線で残った接続を妨げている配線の引き剥がしと再配線も行い、手で引いた配線はそのまま残します。処理はワーカーで動き、残りの接続数を数えながら進むので、高密度の基板でもエディタが固まることはありません。
      <br><br>
      45° 曲げ・円弧・ビアに対応したインタラクティブ配線、セグメントや角のドラッグによる配線の修正、ブラインド/ベリードビア対応の最大 32 層の銅箔層、裏面実装部品、自由な基板外形、取り付け穴、KiCad 独自フォントのテキスト、寸法線、サーマルスポークとスティッチングビア付きのベタとゾーン。
      <br><br>
      作業中のレイヤーは最前面に描かれ、他のレイヤーは薄く、暗く、または非表示に切り替えられます（<code>⇧S</code>）。ベタは塗りつぶし、輪郭のみ、非表示から選べます。配線、パッド、シルクが重なっている場所をダブルクリックすれば、Altium と同じように一覧から目的のものを選べます。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/3d.jpg" alt="Node-328 LED バーの 3D 表示。金色のパッド、めっきスルーホール、シルク、取り付け穴のある緑の基板が、ミリ目盛り付きの暗いグリッドの上に表示され、13 個の部品はここではモデルを描画できないためパッドを表示している旨の通知が出ている" width="100%">
      <br>
      <sub>ここではモデルのない部品はパッドだけを表示します。ホスト版アプリでは KiCad のモデルを描画します。</sub>
      <h3>製造前に完成形を確認</h3>
      光沢のあるレジスト、めっきスルーホール、テンティング/開口ビア、好みの表面処理・レジスト・シルクの色で、基板を 3D 表示します。部品は実在のモデルがある場合にのみ描画し、それらしい形をでっち上げることはしません。
      <br><br>
      レイヤーを分解して層構成を確認したり、1 層だけを表示したり、ネットが通るすべての層をたどったりできます。
      <br><br>
      どの部品にもモデル（STEP、OBJ、WRL、STL、GLB）をドロップして割り当てられます。STEP ファイルは Web Worker 上の OpenCascade で読み込むため、データが手元のマシンから出ることはありません。ホスト版アプリでは KiCad の 3D ライブラリとサプライヤーのモデルも描画します。
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/checks.jpg" alt="チェックパネルを開いた ESP32 ロボットコントローラの基板。警告が 1 件表示されている: C4 が U2 のピン 24（VM1）から 7.1 mm 離れており、3 mm 未満が目安" width="100%">
      <br>
      <sub>受け持つピンから離れすぎたパスコンを検出し、その場所を指摘。</sub>
      <h3>電子回路を理解したチェック</h3>
      DRC は配線幅、クリアランス、ドリル径、アニュラリング、穴間距離、銅箔と基板端の距離、パッド上のビア、パッドにかかるシルクを検査します。JLCPCB、PCBWay、OSH Park を選べば、そのメーカーの層構成と製造限界がワンクリックで基板とルールに反映され、そのメーカーで製造できる基準で基板をチェックします。
      <br><br>
      ERC も備えています。直列抵抗のない LED、両端子が同じネットにつながった 2 ピン部品、他のどのピンにもないラベルなどを検出します。項目をクリックすれば原因の部品が選択され、誤検出は以後ずっと無視するよう設定できます。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/export.jpg" alt="ESP32 ロボットコントローラの上に開いたエクスポートダイアログ。形式が Manufacturing、Other tools、Mechanical、Project に分類され、Fabrication files が選択されて zip の中身が表示されているほか、DRC エラーも未配線もなくチェックに合格したことが示されている" width="100%">
      <br>
      <sub>基板メーカー、実装業者、他のツールが必要とするものすべてと、基板にまだ足りないものを、ダウンロード前に確認。</sub>
      <h3>どこへでも持ち出せる</h3>
      ベタ・レジスト・メタルマスク（ペースト）層を含む RS-274X ガーバー、長穴対応の Excellon ドリルデータ、BOM、実装座標データ、製造指示書を zip にまとめて出力。JLCPCB 向けには同社独自の形式で、ガーバー、LCSC 型番による BOM、JLCPCB のフットプリントの向きに合わせて各部品の回転を調整した CPL を出力します。ルールとネットクラスを引き継いだ KiCad 9 プロジェクトと Altium Designer プロジェクト（ベータ版）はいずれも部品の 3D モデル付き。tscircuit 向けの Circuit JSON、メカ CAD 向けに基板全体をまとめた STEP アセンブリも出力できます。エクスポートダイアログには各ファイルの中身と、製造前に基板にまだ必要なものが表示され、ホスト版アプリからは PCBWay や OSH Park に基板を送ってそのまま発注できます。
      <br><br>
      <b>KiCad、Altium、EAGLE を読み込み。</b>1 つの Import メニューから、KiCad のプロジェクト・基板・回路図（KiCad 6 以降と、KiCad 4・5 の回路図）、Altium Designer のプロジェクト・基板・回路図、EAGLE の基板と回路図を、シート、バス、ゾーン、ネットクラス、ルールごと読み込めます。エディタがまだ扱えない要素はレポートに明記され、黙って捨てられることはありません。
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/dashboard.jpg" alt="プロジェクトのダッシュボード。Import、Import KiCad、New project のボタンと、空のプロジェクト、プレビュー付きの 5 つのサンプル基板（ESP32 robot controller、Node-328 LED bar、555 LED blinker、3.3 V supply、ATmega328P minimal）が並んでいる" width="100%">
      <br>
      <sub>配線済みの 5 つのサンプルから始められます。開くと自分用のコピーになります。</sub>
      <h3>データはあなたのブラウザに</h3>
      プロジェクトは作業しながらブラウザ内に自動保存され、どこでも開けるバージョン付きの単一ファイルとしてダウンロードできます。古い形式のファイルは開くときに移行され、より新しいバージョンのファイルは壊さずに読み込みを拒否します。
      <br><br>
      1 つのプロジェクトを 2 つのタブで開くと、互いの編集、カーソル、選択がそれぞれに表示され、元に戻す操作は自分の編集だけを取り消します。ホスト版アプリで複数人が使うリアルタイム共同編集と同じ仕組みです。
      <br><br>
      パネルは VS Code のように右側にタブとしてドッキングでき、Inspect、Parts、Rule checks、Version history を横に並べることも縦に重ねることもできます。ライト/ダークテーマ、Parts・配線ツール・Sakura を指し示す初回のヒント、すべてのツールのショートカット（<code>?</code> で一覧表示）、すべての変更の取り消しに対応。
    </td>
  </tr>
</table>

<br>

## 機能一覧

<table>
  <tr>
    <td width="33%" valign="top">
      <h4>🧰 部品</h4>
      基本部品を内蔵: 抵抗、コンデンサ（セラミック、電解、タンタル）、インダクタ、可変抵抗、水晶振動子、ダイオード、LED、バイポーラトランジスタと MOSFET、電源/GND シンボル、電池・コイン電池ホルダー、スイッチ、リレー、ブザー。
      <br><br>
      それ以外の部品はプロジェクトの部品として、KiCad のシンボル・フットプリント・3D モデルから読み込むか、部品エディタで作成します。検索は値やパッケージを理解するので、<code>10k 0603</code> と入力すれば 10k の 0603 抵抗を配置できます。
    </td>
    <td width="33%" valign="top">
      <h4>✏️ 回路図</h4>
      ワイヤー · ネットラベル · グローバルラベルとポート · 電源/GND シンボル · ジャンクション · 未接続フラグ · ブロック · 階層シート（シンボルは Altium 方式で描画） · 図枠・区分・自動入力される表題欄付きのページ · バス · バリアント · タイトルや注記用のテキスト、線、矢印、多角形、矩形 · コピー、貼り付け、複製 · Tidy · Clean up · ネットを保ったままの回転、反転、ドラッグ。
      <h4>🟥 基板</h4>
      自動配置 · 詰め直し · 全層での自動配線 · BGA ファンアウト · インタラクティブ配線 · 配線の修正 · 円弧 · ビア · 最大 32 層の銅箔層 · ネットクラス · ネットごとの配線幅 · ベタとゾーン · キープアウト · サーマルスポーク · スティッチングビア · 部品と銅箔のロック · 自由な基板外形、切り欠き、取り付け穴 · 寸法線 · 参照画像 · 他レイヤーの表示/減光/非表示 · 重なった箇所での選択リスト · リファレンスの移動/非表示/リセット · 層構成、銅箔厚、表面処理、レジストとシルクの色 · JLCPCB、PCBWay、OSH Park のプロファイル · mm または mil 単位のデザインルール · レイヤーを分解した 3D ビュー。
    </td>
    <td width="33%" valign="top">
      <h4>📤 エクスポート</h4>
      ガーバー RS-274X · Excellon ドリル · BOM（CSV） · 実装座標データ（CSV） · 製造指示書 · JLCPCB 向け BOM と CPL · 3D モデル付き KiCad 9 プロジェクト · 3D モデル付き Altium Designer プロジェクト（ベータ版） · Circuit JSON · STEP AP214 アセンブリ · 3D ビューからの PNG · プロジェクトファイル。
      <h4>⌨️ ショートカット</h4>
      回路図: <code>W</code> ワイヤー · <code>L</code> ラベル · <code>B</code> ブロック · <code>R</code> 回転 · <code>T</code> Tidy · <code>⌘G</code> グループ化。<br>
      基板: <code>W</code> 配線 · <code>V</code> ビア · <code>L</code> レイヤー · <code>F</code> 裏返し · <code>⇧S</code> 他レイヤーの表示。<br>
      共通: <code>⌘Z</code> 元に戻す · <code>⌃L</code> Sakura · <code>⌘B</code> シート · <code>?</code> ショートカット一覧。
    </td>
  </tr>
</table>

<br>

## 内部の仕組み

- **独自のドキュメントモデル。** 型付けされた ECAD プロジェクトを純粋関数で編集します。描いたものと
  画面表示の間にコンパイル工程はありません。接続情報、チェック、エクスポートはすべて同じモデルを読みます。
- **ネットは不可侵。** 移動、回転、貼り付け、ドラッグ、Tidy はすべてネットリストと照合されます。
  2 つのネットをショートさせたりピンを切り離したりする編集は、理由を一文で示して拒否され、
  何も変更されません。
- **要所で高速。** 空間インデックス、メモ化された解析、Web Worker で動く自動配線・Tidy・
  STEP 読み込み。3D ビューと KiCad・Altium・EAGLE のコンバーターは、必要になったときにだけ読み込みます。
- **しっかりしたファイル形式。** バージョン付きで、読み込み時に移行され、未知のフィールドも
  受け入れて保存後も保持します。
- **編集は変更として伝わる。** すべての編集はプロジェクトの要素に対する変更のリストとして記述され
  （`host/project-changes.ts`）、開いているすべてのコピーで同じように適用されます。そのため 2 人でも
  2 つのタブでも、互いに上書きすることなく 1 つのプロジェクトを編集できます。
- **無料ツールのエンジン。** trycherryblossom.com にあるログイン不要のツール、
  [KiCad ビューア](https://www.trycherryblossom.com/tools/kicad-viewer)、
  [PCB 設計チェッカー](https://www.trycherryblossom.com/tools/pcb-design-checker)、
  [BOM ジェネレーター](https://www.trycherryblossom.com/tools/bom-generator)、
  [自動配線ツール](https://www.trycherryblossom.com/tools/pcb-autorouter)、
  [KiCad → Altium コンバーター](https://www.trycherryblossom.com/tools/kicad-to-altium-converter)は、
  このエディタのインポート、チェック、配線エンジン、エクスポートを訪問者のブラウザ上で動かしています
  （[`src/freetools.ts`](src/freetools.ts)）。基板データがマシンの外に出ることはありません。
- **徹底したテスト。** 5,000 件を超えるユニットテスト。ランダムなシートにランダムな編集を加える
  ファザー、Circuit JSON と KiCad を経由するラウンドトリップ、書き出した STEP と KiCad データの
  読み戻し検証、Altium と EAGLE の設計の読み込みと比較、さらにコピーの場所を指定すればオープンソースの
  KiCad 基板約 1,500 枚を読み込むコーパステスト（`npm run test:corpus`）を含みます。加えて、
  実際のブラウザでエディタを操作する Playwright のテストスイートもあります。

## クイックスタート

**Node 24** が必要です（[`.nvmrc`](.nvmrc) を参照）。

```bash
git clone https://github.com/cherryblossomhq/pcb-editor
cd pcb-editor
npm install
npm run dev          # http://localhost:5173
```

環境変数も API キーも、用意すべき外部サービスも不要です。

```bash
npm run check        # 型チェック、ユニットテスト、本番ビルド
npm run test:e2e     # ブラウザテスト（初回のみ先に npm run test:e2e:install を実行）
npm run build        # dist/ に静的サイトを出力
```

ビルド結果は静的なシングルページアプリです。`dist/` はどこにでもホストできます。すべてのパスが
`index.html` にフォールバックするように設定すれば、プロジェクトへのリンク（`/p/<id>`）でそのプロジェクトが開きます。

初めてのコントリビューターと AI エージェントは、まず [`AGENTS.md`](AGENTS.md) を読んでください。
アーキテクチャ、ファイル形式、Tidy と配線エンジンの仕組み、ハマりやすい点がまとめてあります。

> [!IMPORTANT]
> **開発初期段階です。** 回路図エディタと基板エディタは一通り動作し、サンプルはガーバーデータの
> 出力まで通りますが、粗削りな部分や互換性のない変更があることをご承知おきください。
> 高密度の基板では、自動配線が最後のいくつかの接続を残すことがあり、シミュレーション機能はまだありません。
> Issue を立てる際は、再現手順、使用ブラウザ、そして共有可能であればプロジェクトファイルを添えてください。

## デスクトップアプリ（ベータ）

[`desktop/`](desktop) は、エディタを macOS・Windows・Linux 向けのデスクトップアプリにしたものです（Electron 製）。

- **オフラインで動作。** プロジェクトはフォルダ内のファイル（既定は `~/Documents/Cherry Blossom`）で、エディタ独自のプロジェクトファイル形式です。
- **自分の AI を使える。** アプリが PC 上で MCP サーバーを動かすので、Claude Code・Claude Desktop・Cursor など任意の MCP クライアントが、あなたのプロジェクトで Sakura のツールを使えます。編集はアプリにリアルタイムで反映されます。各クライアントの設定は **Help > Connect Your AI** にあります。

インストーラーは [Releases](https://github.com/cherryblossomhq/pcb-editor/releases) に添付されています。まだ署名されていないため、macOS では初回に「システム設定 > プライバシーとセキュリティ > このまま開く」で一度許可してください。自分でビルドする場合：

```bash
npm install          # リポジトリのルートで
cd desktop && npm install
npm start            # ビルドしてアプリを開く
npm run dist         # この OS 用のインストーラーを desktop/release/ に作成
```

詳しくは [`desktop/README.md`](desktop/README.md) を参照してください。

## コントリビューション

**現在、プルリクエストは受け付けていません。** プロジェクトはまだ初期段階で、アーキテクチャそのものが
日々変わっています。時間をかけて作っていただいた PR も、レビューされないまま放置されたり、私たちが
書き直している部分と衝突して閉じられたりするかもしれません。あなたの貴重な時間を無駄にしないよう、
先にお伝えしておきます。

バグ報告は本当に助かります。[Issue を作成](https://github.com/cherryblossomhq/pcb-editor/issues)してください。
セキュリティ上の問題を見つけた場合は、公開の場に投稿せず、メンテナーに直接ご連絡ください。

---

## ライセンスとクレジット

[AGPL-3.0-or-later](LICENSE)。商用利用、改変、再配布、これを元にしたビジネスも自由です。
唯一の義務は、改変版を配布する場合、または改変版を他者が利用するネットワークサービスとして運用する
場合に、その利用者へ改変版の完全なソースコードを同じライセンスで提供することです。

このエディタで基板を設計すること（販売する基板を含む）には、一切の義務が生じません。このライセンスが
対象とするのはエディタのソースコードであり、あなたの回路ではありません。

サードパーティのコンポーネントには、それぞれのライセンスが適用されます。
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) を参照してください。「Cherry Blossom」の名称と
桜のロゴは商標であり、ライセンスの対象外です。フォークする場合は名称とブランドを変更してください。

<sub>KiCad、Altium、EAGLE、JLCPCB、PCBWay、OSH Park およびその他の製品名は、各所有者の商標です。Cherry Blossom は独立したプロジェクトであり、これらの企業と提携関係になく、承認も受けていません。これらの名称は、互換性のあるワークフローとファイル形式を説明する目的でのみ使用しています。</sub>

<p align="center">
  <a href="https://www.trycherryblossom.com"><img src="public/logo.svg" width="28" alt="Cherry Blossom"></a><br>
  <sub>ハードウェアコミュニティのために 🌸 を込めて。</sub>
</p>

## スター履歴

[![スター履歴のグラフ](https://api.star-history.com/svg?repos=cherryblossomhq/pcb-editor&type=Date)](https://www.star-history.com/#cherryblossomhq/pcb-editor&Date)
