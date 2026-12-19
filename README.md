# kotoba — 英単熟語4択学習アプリ

Googleスプレッドシートを単語帳として使う、スマホ・PC対応の学習アプリです。HTML・CSS・JavaScriptだけで動き、ビルドやAPIキーは不要です。

- [アプリを開く](https://mintbomber.github.io/kotoba-app01/)
- [GitHubリポジトリ](https://github.com/mintBomber/kotoba-app01)
- [単語リストを開く](https://docs.google.com/spreadsheets/d/1wJvVk7NztrH_NkQ2eSzkgPwE23gZ6mb9tKOmR7UjkoQ/edit)

## 使い方

1. アプリを開き、「リスト更新」を押してスプレッドシートの最新データを読み込みます。
2. 英語→日本語、または日本語→英語を選び、4択クイズを始めます。
3. 回答後に意味・詳しい説明・例文を確認できます。音声ボタンで英語の発音を聞けます。音声の種類や利用可否は端末・ブラウザによって異なります。
4. 間違えた語は苦手語の復習で学び直せます。単語リストでは検索もできます。

学習記録はブラウザの`localStorage`に保存されます。単語リストは各端末で共通ですが、進捗は端末・ブラウザごとです。ブラウザの保存データを削除すると進捗も消えます。

## スプレッドシートの形式と追記

1行目を見出しとし、2行目以降に1行1語で追記します。見出しは次の名前を維持してください。

| 列 | 見出し | 内容 |
| --- | --- | --- |
| A | `Words` | 英単語・熟語（必須） |
| B | `Meaning` | クイズで使う日本語の意味（必須） |
| C | `Meaning(detail)` | 意味の補足・詳しい説明 |
| D | `Pronounce` | 発音表記 |
| E | `Example` | 英語の例文 |
| F | `Translate` | 例文の日本語訳 |

確認時の登録語は`quiver`、意味は`(小刻みに)震える`でした。`Words`または`Meaning`が空の行は学習対象になりません。

追記がGoogle Sheetsに保存されたら、各端末で「リスト更新」を押してください。アプリを再公開する必要はありません。

登録語が4語未満、または同じ意味の語が多く選択肢が不足する間は、4択を成立させるためにサンプルを誤答候補として補助的に使います。サンプルは学習対象や登録語数には追加されません。接続に失敗した場合は「サンプル12語で試す」から体験することもできます。

3回連続で正解すると「身についた単語」になります。誤答や「まだわからない」で苦手語に入り、復習して3回連続で正解すると苦手語を卒業します。列順の変更にも対応します。同じ英語の重複行は意味をまとめて1語として扱い、意味を修正しても学習記録を引き継ぎます。

アプリは初回表示時にもシートを読み込みます。通信できないときは保存済みリストで学習できます。一度オンラインで開くとアプリ本体も端末にキャッシュされます。シートの更新にはインターネット接続が必要です。

このスプレッドシートは、ログインなしのGViz読み込みを確認済みです。今後共有を変更する場合は「リンクを知っている全員：閲覧者」を維持してください。この方式ではリンクを知る人が単語帳を閲覧できます。追記・編集には、所有者または編集権限を持つGoogleアカウントを使います。アプリからスプレッドシートへの書き込みは行いません。

## ローカルで起動する

App01で次を実行し、`http://localhost:8080`を開きます。

```powershell
python -m http.server 8080
```

Pythonが`py`コマンドとしてインストールされている場合は、`py -m http.server 8080`でも起動できます。

テストはNode.jsで実行します。依存パッケージのインストールは不要です。

```powershell
node --test tests/core.test.mjs tests/progress.test.mjs
```

## GitHub Pagesで無料公開する

GitHub Freeでは、Publicリポジトリの静的サイトを無料で公開できます。

1. GitHubでこのアプリ専用のPublicリポジトリを作成します。
2. **App01の中身**をリポジトリ直下へアップロードします。`index.html`を直下に配置し、`.nojekyll`も含めます。
3. リポジトリの **Settings → Pages** を開きます。
4. **Build and deployment → Source → Deploy from a branch** を選択します。
5. **Branch → main / (root) → Save** を選択します。
6. 公開後、同じ画面の **Visit site** でURLを確認します。通常は`https://mintBomber.github.io/<リポジトリ名>/`です。公開や変更の反映には最大10分程度かかる場合があります。

このURLをスマホ・PCのブラウザで開くと、同じ単語帳を利用できます。スプレッドシートの追記は「リスト更新」で取得し、アプリ自体を修正した場合は変更ファイルをGitHubへアップロードします。

ブランチから公開する場合、公開元フォルダは`/`または`/docs`です。既存リポジトリの`/App01`をそのまま公開元に選ぶことはできません。その構成ではGitHub Actionsによる公開が必要です。

## 公式資料

- [GitHub Pagesの公開元設定・無料利用条件](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [GitHub Pagesのサイト作成・反映時間](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
- [Google SheetsのGViz接続と認証要件](https://developers.google.com/chart/interactive/docs/spreadsheets)
- [Google Driveの共有設定](https://support.google.com/drive/answer/7166529)
