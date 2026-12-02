import JSZip from "jszip";
import QRCode from "qrcode";
import type { GradeId, Member } from "../types";

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "_").trim() || "qr";
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

export async function renderMemberQrBlob(
  member: Member,
  gradeLabel: string
): Promise<Blob> {
  const width = 420;
  const height = 500;
  const qrSize = 320;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  // White card background with subtle border
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#dee2e6";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  // Grade label at top
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.fillStyle = "#6c757d";
  ctx.font = "600 18px Tahoma, Arial, sans-serif";
  ctx.fillText(gradeLabel, width / 2, 36);

  // Member name above the QR code
  ctx.fillStyle = "#111827";
  ctx.font = "bold 26px Tahoma, Arial, sans-serif";
  const lines = wrapTextLines(ctx, member.name, width - 48);
  const startY = lines.length === 1 ? 82 : 70;
  lines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, startY + idx * 32);
  });

  // Render QR code onto temporary canvas then draw below the name
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, member.qrPayload, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  ctx.drawImage(qrCanvas, (width - qrSize) / 2, 130, qrSize, qrSize);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to encode QR PNG"));
    }, "image/png");
  });
}

export async function downloadMemberQrPng(
  member: Member,
  gradeLabel: string
): Promise<void> {
  const blob = await renderMemberQrBlob(member, gradeLabel);
  triggerBlobDownload(blob, `${sanitizeFilename(member.name)}.png`);
}

export async function downloadBulkQrZip(
  members: Member[],
  gradeId: GradeId,
  gradeLabel: string
): Promise<void> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const member of members) {
    const base = sanitizeFilename(member.name);
    const count = usedNames.get(base) ?? 0;
    usedNames.set(base, count + 1);
    const filename = count === 0 ? `${base}.png` : `${base}_${count + 1}.png`;
    const blob = await renderMemberQrBlob(member, gradeLabel);
    zip.file(filename, blob);
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  triggerBlobDownload(zipBlob, `qr_${gradeId}.zip`);
}
