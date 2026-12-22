// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';

import { Message } from '@/components/ui/message';


/** 読み取りの間隔（ミリ秒） */
const SCAN_INTERVAL_MS = 250;

/** jsQR で解析する際の画像の最大辺（大きすぎると解析が遅くなるため縮小する） */
const MAX_DECODE_SIZE = 720;

type Decoder = (video: HTMLVideoElement, canvas: HTMLCanvasElement) => Promise<string | null>;

type BarcodeDetectorLike = {
    detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
};

type BarcodeDetectorConstructor = {
    new (options: { formats: string[] }): BarcodeDetectorLike;
    getSupportedFormats?: () => Promise<string[]>;
};


/**
 * QRコードの解析処理を用意する。
 *
 * ブラウザ標準の BarcodeDetector API が利用できればそれを使い、
 * 利用できないブラウザ（Safari など）では jsQR で解析する。
 *
 * @returns 映像の現在のフレームからQRコードを読み取る関数
 */
async function createDecoder(): Promise<Decoder> {
    const NativeDetector = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
    if (NativeDetector) {
        const formats = await NativeDetector.getSupportedFormats?.().catch(() => []) ?? ['qr_code'];
        if (formats.includes('qr_code')) {
            const detector = new NativeDetector({ formats: ['qr_code'] });
            return async (video) => {
                const codes = await detector.detect(video);
                return codes[0]?.rawValue ?? null;
            };
        }
    }

    // 標準APIに対応していないブラウザでのみ読み込む
    const { default: jsQR } = await import('jsqr');
    return async (video, canvas) => {
        const scale = Math.min(1, MAX_DECODE_SIZE / Math.max(video.videoWidth, video.videoHeight));
        const width = Math.round(video.videoWidth * scale);
        const height = Math.round(video.videoHeight * scale);
        if (width === 0 || height === 0) return null;
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return null;
        context.drawImage(video, 0, 0, width, height);
        const image = context.getImageData(0, 0, width, height);
        return jsQR(image.data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null;
    };
}


/**
 * 映像からQRコードを一定間隔で読み取り続ける。
 *
 * @param video - カメラ映像
 * @param canvas - 解析に使用するキャンバス
 * @param decode - QRコードの解析処理
 * @param onText - QRコードを読み取ったときに呼び出す関数
 * @returns 読み取りを停止する関数
 */
function startScanLoop(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    decode: Decoder,
    onText: (text: string) => void,
): () => void {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
        if (stopped) return;
        if (video.readyState >= video.HAVE_CURRENT_DATA) {
            try {
                const text = await decode(video, canvas);
                if (text && !stopped) onText(text);
            } catch (e) {
                console.error('Failed to decode QR code', e);
            }
        }
        if (!stopped) timer = setTimeout(() => void tick(), SCAN_INTERVAL_MS);
    };
    void tick();

    return () => {
        stopped = true;
        clearTimeout(timer);
    };
}


type Properties = {
    /** QRコードを読み取ったときに呼び出される */
    onDetect: (text: string) => void;
};

/**
 * カメラ映像からQRコードを連続して読み取るコンポーネント。
 *
 * 表示されている間カメラを使用し、非表示（アンマウント）になるとカメラを停止する。
 */
export default function QrCodeScanner({ onDetect }: Properties) {
    const videoReference = useRef<HTMLVideoElement>(null);
    const canvasReference = useRef<HTMLCanvasElement>(null);
    const onDetectReference = useRef(onDetect);
    const [error, setError] = useState('');

    useEffect(() => {
        onDetectReference.current = onDetect;
    }, [onDetect]);

    useEffect(() => {
        let stream: MediaStream | null = null;
        let stopScanLoop: (() => void) | undefined;
        let cancelled = false;

        const start = async () => {
            if (!navigator.mediaDevices?.getUserMedia) {
                setError('このブラウザではカメラを利用できません。');
                return;
            }
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: 'environment' },
                    audio: false,
                });
            } catch (e) {
                console.error(e);
                setError('カメラを起動できませんでした。カメラの使用が許可されているか確認してください。');
                return;
            }
            const video = videoReference.current;
            const canvas = canvasReference.current;
            if (cancelled || !video || !canvas) {
                // カメラの起動中に閉じられた場合も、取得したカメラを確実に停止する
                for (const track of stream.getTracks()) track.stop();
                return;
            }
            video.srcObject = stream;
            await video.play().catch(() => {});
            const decode = await createDecoder();
            if (cancelled) return;
            stopScanLoop = startScanLoop(video, canvas, decode, (text) => onDetectReference.current(text));
        };

        void start();
        return () => {
            cancelled = true;
            stopScanLoop?.();
            for (const track of stream?.getTracks() ?? []) track.stop();
        };
    }, []);

    return (
        <div className="space-y-2">
            <div className="relative overflow-hidden rounded-lg bg-black">
                <video ref={videoReference} className="h-auto w-full" playsInline muted />
                <div className="pointer-events-none absolute inset-[15%] rounded-lg border-4 border-white/70" />
            </div>
            <canvas ref={canvasReference} className="hidden" />
            {error && <Message tone="error">{error}</Message>}
        </div>
    );
}
