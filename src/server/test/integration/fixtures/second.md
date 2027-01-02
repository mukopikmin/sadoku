# Second Document

This is a second Markdown fixture for checking document selection in directory
preview mode.

## 差分の見比べ方

「Changes」をオンにして、赤の削除と緑の追加を確認します。
後半の「Access Policy」では表・コード・Mermaid の変更も比較できます。

### インライン差分

#### 数値の置換

操作履歴は90日間保存されます。保存期間を過ぎた履歴は自動的に削除されます。

#### リスト項目への追記

- 新しいコメントを受け取ったときにメールで通知する
- 毎週月曜日にレポートを送信する
- メンテナンス情報を表示する

#### 番号付きリストの一部を置換

1. 設定を開く
2. 通知を有効にする
3. 設定を保存する

#### 文字の削除

担当者👩‍💻に通知します。

#### 見出しの一部を置換

##### 利用ガイド（2025年版）

見出しのリンクは変更後のタイトルを参照します。

#### 英単語の置換

Enable notifications

#### 短い数値と単位

30日

#### 単語だけの置換

Draft

#### 複数箇所の変更

平日は9時から17時まで、土曜は10時から15時まで受け付けます。

#### 複数行の段落

The request timeout is 30 seconds.
This setting applies to every review session.

This paragraph stays unchanged when the preview samples are prepared.

#### 太字と斜体

保存期間は **30日間** です。更新は *毎週月曜日* に行います。

#### リンクの表示文字列

詳細は [利用ガイド 第1版](https://example.com/guide) を参照してください。

#### インラインコード

接続設定の `timeout = 30` を確認してください。

#### 引用

> 申請は2日前までに提出してください。

#### 複数行の引用

> 申請の受付時間は次のとおりです。
> 平日は **17時** まで受け付けます。

#### 表のセル内の変更

| 設定項目 | 設定値 | 適用先 |
| --- | --- | --- |
| タイムアウト | **30秒** | すべての接続 |
| 再試行回数 | `2` 回 | バックグラウンド処理 |
| 完了通知 | メール | |

#### コードの行内の変更

```ts
const options = {
  timeout: 30,
  retries: 2,
};
```

#### コードの行の追加と削除

```ts
const client = createClient(options);
client.debug();
const result = await client.fetch();
return result;
```

### ブロック差分

#### 表の列の追加

| 通知先 |
| --- |
| メール |

#### コードの言語変更

```js
const enabled = true;
```

#### 全面的な書き換え

オーナーは、メンバーごとに閲覧・編集・共有の権限を設定できます。

#### 変更が5か所に分散

月曜は9時、火曜は9時、水曜は9時、木曜は9時、金曜は9時に開始します。

#### 旧版にコメントがある場合

バックアップは30日間保持されます。
保存期間を過ぎると、古いバックアップから順に自動で削除されます。

#### リンク先の変更を含む段落

**重要** な設定は [利用ガイド](https://example.com/guide) の `settings` を確認してください。

#### 画像を含む段落

![Sadoku](../assets/favicon.ico) アプリの設定を開きます。

#### チェックリスト

- [ ] 設定を確認する

#### 入れ子のリスト

- 通知の対象
  - 管理者のみ

#### 連続する段落の変更

メール通知は毎朝9時に送信します。

集計結果は毎晩8時に配信します。

#### 見出しレベルの変更

##### 申請の手順

#### 段落の分割

申請書を作成します。管理者に承認を依頼します。

#### 段落の統合

管理者が内容を確認します。

承認後に利用を開始できます。

#### リストへの変換

対象は管理者と編集者です。

#### 段落の追加と削除

紙の申請書を窓口に提出してください。

受付後に確認メールを送信します。

## Checklist

- Switch between this document and `comprehensive.md`.
- Add a comment to confirm comments remain scoped to this document.
- Edit this line to confirm document-scoped hot reload works.

## Sample Code

```ts
const documentName = "second.md";
console.log(`Previewing ${documentName}`);
```

## Access Policy

Reviewers authenticate with workspace API keys.

API keys expire after 30 days and are rotated manually.

| Setting | Value |
| --- | --- |
| Authentication | API key |
| Lifetime | 30 days |

```ts
const authentication = "api-key";
const tokenLifetime = "30d";
```

```mermaid
graph TD
  Request --> APIKey[API key]
  APIKey --> Review[Review]
```

## Review Notes

Review notes remain attached to their current document.

Legacy API keys may be reused across review sessions.

Resolved feedback remains available in the comment history.

Review decisions are saved with the document.
