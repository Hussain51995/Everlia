import QRCode from "qrcode";

export async function generateQrPngBuffer(
  url: string,
  size = 280,
  darkColor = "#0B1F3D",
  lightColor = "#00000000"
): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: "png",
    width: size,
    margin: 1,
    errorCorrectionLevel: "M",
    color: {
      dark: darkColor || "#0B1F3D",
      light: lightColor || "#00000000",
    },
  });
}
