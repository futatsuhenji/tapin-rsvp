# Tap'n出欠

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![Build](https://github.com/futatsuhenji/tapin-rsvp/actions/workflows/build.yaml/badge.svg)](https://github.com/futatsuhenji/tapin-rsvp/actions/workflows/build.yaml)
[![Test](https://github.com/futatsuhenji/tapin-rsvp/actions/workflows/test.yaml/badge.svg)](https://github.com/futatsuhenji/tapin-rsvp/actions/workflows/test.yaml)  
![Next.js](https://img.shields.io/badge/-Next.js-000000.svg?logo=next.js&style=for-the-badge)
![TailwindCSS](https://img.shields.io/badge/-TailwindCSS-000000.svg?logo=tailwindcss&style=for-the-badge)
![React](https://img.shields.io/badge/-React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/-TypeScript-000000.svg?style=for-the-badge&logo=typescript&logoColor=61DAFB)
![PostgreSQL](https://img.shields.io/badge/-Postgresql-336791.svg?logo=postgresql&style=for-the-badge&logoColor=white)
![Valkey](https://img.shields.io/badge/-Valkey-475569.svg?style=for-the-badge)

メールでのイベント出欠調査を楽々に。招待メールに埋め込まれたボタンをワンクリックするだけで回答完了。  
返信メールの管理も集計作業も不要なWebサービスです。当日の受付や会費徴収サポートにも対応！

## 技術スタック

- Next.js
- Tailwind CSS
- PostgreSQL
- Valkey
- Drizzle ORM

Next.js、および関連するマーク、デザイン、ロゴは、米国およびその他の国における Vercel, Inc. またはその関連会社の商標または登録商標です。  
Tailwindの名称およびロゴは、Tailwind Labs Inc.の商標です。   
Postgres 、PostgreSQL、およびSlonikロゴは、PostgreSQL Community Association of Canadaの商標または登録商標であり、同協会の許可を得て使用しています。  
Valkeyの名称およびロゴは、LF Projects, LLCの商標です。

> [!NOTE]
> 本ソフトウェアおよび本サービスは、各商標権者とは提携・関係しておらず、各商標権者による推奨、承認または認定を受けたものではありません。

## 実行

### 開発環境

本プロジェクトの開発環境は [VSCode Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) によって管理されています。

```sh
pnpm dev
```

マイグレーションは、サーバーの起動時に自動的に適用されます。
スキーマ（`src/db/schema.ts`）を変更した場合は、`pnpm db:generate` でマイグレーションを作成してから、サーバーを再起動してください。

### 本番環境

1. `compose.override.yml.sample` をもとに `compose.override.yml` を作成
2. `.env` に `SMTP_HOST`・`SMTP_PORT`・`SMTP_USER` を設定（`.env.sample` を参照）
3. `.secrets/*.sample` をもとに、パスワードなどの秘密情報を `.secrets/` に作成
4.
```sh
docker compose up --build
```

### Gmail連携（任意）

管理者が自分のGmailを連携し、イベントのメールをそのアドレスから送信できます。設定しない場合、この機能は無効になります。

1. Google CloudでGmail APIを有効にし、OAuthクライアント（ウェブアプリケーション）を作成
    - 承認済みのリダイレクトURI: `<NEXT_PUBLIC_APP_URL>/api/auth/google/callback`
    - スコープ: `openid`・`email`・`https://www.googleapis.com/auth/gmail.send`
2. `.secrets/google_client_secret` と `.secrets/encryption_key` を作成（`.secrets/*.sample` を参照）
3. `.env` に次の値を設定
```sh
GOOGLE_CLIENT_ID="（クライアントID）"
GOOGLE_CLIENT_SECRET_FILE=".secrets/google_client_secret"
ENCRYPTION_KEY_FILE=".secrets/encryption_key"
```

暗号鍵を変更すると、連携済みのGmailはすべて連携し直す必要があります。  
OAuth同意画面の公開ステータスが「テスト」の間は、連携が7日で失効します。

### 参加者からのメールの受信（任意）

参加者がイベントのメールに返信すると、管理画面の「メッセージ」に表示され、管理者全員に転送されます。
管理者のメールアドレスは参加者に表示されません。設定しない場合、参加者からの返信は送信元のアドレスに届きます。

1. IMAPで読めるメールボックスを用意
    - `inbox@example.com` に加えて、`inbox+xxx@example.com`（プラスアドレス）宛てのメールが、同じ受信トレイ（INBOX）に届くこと
    - このアプリ専用にすること（メールは読み取るだけで、削除や既読への変更は行いません。古いメールは必要に応じて削除してください）
2. `.secrets/imap_password` を作成（`.secrets/imap_password.sample` を参照）
3. `.env` に次の値を設定
```sh
IMAP_HOST="imap.example.com"
IMAP_USER="inbox@example.com"
INBOUND_MAIL_ADDRESS="inbox@example.com"
IMAP_PASSWORD_FILE=".secrets/imap_password"
```

TLS（993番ポート）で接続します。STARTTLSを使う場合は `IMAP_SECURITY="starttls"` を、ポートを変える場合は `IMAP_PORT` を設定してください。
新しいメールは1分ごとに確認します。設定に誤りがある場合や接続できない場合は、サーバーのログに原因が出力されます。
