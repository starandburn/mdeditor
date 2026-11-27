# Markdown学習用Webエディタ

本ソフトウェアは、Markdownの学習・演習を目的とするWebエディタです。

「かんたんmdくん」（原作者：phys_ken）をもとにした教材用の改変版です。

- 原作名：かんたんmdくん
- 原作リポジトリ：[phys-ken/2024informatics_ic](https://github.com/phys-ken/2024informatics_ic)
- 原作エディタ：[Markdown editor](https://phys-ken.github.io/2024informatics_ic/tools/markdown_edit/)
- 原作ライセンス：GNU General Public License v3（GNU GPL v3）

本改変版もGNU GPL v3の条件に従います。ライセンス全文は [LICENSE](LICENSE) またはアプリのフッターにある [GNU GPL v3ライセンス閲覧ページ](license.html) を参照してください。

原作の帰属情報、改変履歴、外部ライブラリのライセンス情報は [NOTICE.md](NOTICE.md) に記載しています。

現在の改変版バージョン：1.6.6

ヘッダーとフッター、左右ペインの操作部を省スペース表示にまとめ、Flexboxで編集領域を自動伸縮するレイアウトにしています。操作部とエディター領域の余白・間隔・枠線は、ブラウザー拡大率に応じて見かけ上の大きさを補正します。Markdown本文とプレビュー本文の文字サイズや行間は、ブラウザーの拡大率に通常どおり追従します。補正には`devicePixelRatio`を使用するため、OSのディスプレイ倍率をブラウザー拡大率から完全に分離できない場合があります。

Markdown入力欄の内容を全文コピー、全文クリアできます。

誤操作による終了から復旧できるよう、Markdown本文とファイル名をブラウザーに一時保存します。最後の変更から約1秒後に保存し、保存データは3時間以内の次回起動時に復元できます。この機能は緊急復旧専用です。作業の保存にはダウンロードを使用してください。

ダウンロードボタンから、入力中のMarkdown原文を`.md`形式で直接保存できます。

URLの`url`パラメータにMarkdown教材のURLを指定すると、起動時に教材を入力欄へ読み込めます。相対URLの例：`?url=materials/lesson01.md`。外部URLの例：`?url=https%3A%2F%2Fexample.com%2Flesson01.md`。

URL読み込みの対象は、パス末尾の拡張子が`.md`のファイルのみです。`.markdown`、`.txt`、`.md.txt`、拡張子のないURLは読み込めません。

外部URLの読み込みには、配信元がこのエディターからの取得を許可するCORS設定が必要です。CORS制限をエディター側で回避することはできません。HTTP/HTTPSのテキストファイルを対象とし、ファイルサイズは1 MiB以下に制限しています。

画面ヘッダーの`#app-version`に表示バージョンを管理しています。バージョン更新時は、ヘッダー表示とこの記載を合わせて更新してください。
