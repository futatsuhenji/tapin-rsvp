// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

// `licenses.mjs` はビルド時に生成され、Gitでは管理しない。生成前でも型を確認できるように、型だけをここで宣言する

/** 本番環境で使うOSSのパッケージ */
export type LicensedPackage = {
    name: string;
    version: string;
    /** ライセンス名（package.jsonに記載がなければ `Unknown`） */
    license: string;
    /** ライセンスの全文（パッケージに含まれず、ライセンス名からも補えなければ `undefined`） */
    licenseText?: string;
    /** NOTICEファイルの内容 */
    noticeText?: string;
    /** 著作者の表示など、全文に添える文 */
    additionalText?: string;
};

export const packages: ReadonlyArray<LicensedPackage>;
