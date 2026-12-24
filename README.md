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

### ウォレットへの対応（任意）

設定すると、参加者が受付用QRコードをウォレットに追加できるようになります。設定していないウォレットのボタンは表示されません。

- Google ウォレット
  1. [Google Pay & Wallet Console](https://pay.google.com/business/console) で発行者アカウントを作成し、発行者IDを `GOOGLE_WALLET_ISSUER_ID` に設定
  2. Google CloudでGoogle Wallet APIを有効にしてサービスアカウントを作成し、鍵（JSON）を `GOOGLE_WALLET_SERVICE_ACCOUNT_KEY` に設定
  3. Google Pay & Wallet Consoleで、サービスアカウントのメールアドレスを「デベロッパー」のユーザーとして追加
  4. テストユーザーで一度ウォレットに追加してから、公開アクセスを申請（承認されるまでは、テストユーザーだけが追加できる）
- Apple ウォレット（Apple Developer Programへの登録が必要）
  1. [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources) でPass Type IDと証明書を作成し、`APPLE_WALLET_TEAM_ID`・`APPLE_WALLET_PASS_TYPE_ID` を設定
  2. 証明書（PEM）を `APPLE_WALLET_CERTIFICATE`、秘密鍵（PEM）を `APPLE_WALLET_PRIVATE_KEY`、そのパスフレーズを `APPLE_WALLET_PRIVATE_KEY_PASSPHRASE` に設定

Dockerで秘密情報をファイルとして渡す方法は、`compose.override.yml.sample` を参照してください。
