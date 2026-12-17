import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import sharp from "sharp";
import opentype from "opentype.js";
import {
  isCorruptSvgPathData,
  opentypePathToSvgD,
} from "@/lib/artwork/opentype-svg-path";
import { renderPoweredByEverliaPng } from "@/lib/artwork/everlia-logo";
import { composePostcardArtwork } from "@/lib/artwork/compose";
import { defaultDesignConfig } from "@/lib/artwork/types";
import { planThanksIoBackLayout } from "@/lib/mail/thanksio-back-layout";
import type { DesignField } from "@/lib/types/cards";

describe("opentype SVG path NaN regression", () => {
  it("keeps Regular x at size 28 drawable via origin path + translate", async () => {
    const font = opentype.parse(
      readFileSync(
        resolve(process.cwd(), "lib/artwork/assets/fonts/NotoSans-Regular.ttf")
      ).buffer
    );
    const fontSize = 28;
    const pad = 3;
    const origin = font.getPath("x", 0, 0, fontSize);
    const bb = origin.getBoundingBox();
    const ox = -bb.x1 + pad;
    const oy = -bb.y1 + pad;
    const broken = font.getPath("x", ox, oy, fontSize).toPathData(3);
    expect(isCorruptSvgPathData(broken)).toBe(true);

    const d = opentypePathToSvgD(origin);
    expect(d).toBeTruthy();
    expect(isCorruptSvgPathData(d)).toBe(false);

    const gw = Math.max(1, Math.ceil(bb.x2 - bb.x1) + pad * 2);
    const gh = Math.max(1, Math.ceil(bb.y2 - bb.y1) + pad * 2);
    const raw = await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${gw}" height="${gh}"><path d="${d}" fill="#30251F" transform="translate(${ox} ${oy})"/></svg>`
      )
    )
      .ensureAlpha()
      .raw()
      .toBuffer();
    let ink = 0;
    for (let i = 0; i < raw.length; i += 4) {
      if (raw[i + 3]! > 20 && raw[i]! < 80) ink += 1;
    }
    expect(ink).toBeGreaterThan(80);
  });

  it("renders Powered by Everlia without dropping the d glyph", async () => {
    const png = await renderPoweredByEverliaPng(460, 62, "#557393", {
      footerBackground: "#F4F8FB",
    });
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({
      resolveWithObject: true,
    });
    let ink = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i + 3]! > 40 && data[i]! < 120) ink += 1;
    }
    expect(ink).toBeGreaterThan(400);

    const file = resolve(process.cwd(), "tmp/powered-by-regression.png");
    await sharp(png).png().toFile(file);
  });

  it("Approach A+ contact lines keep example.com letters intact", async () => {
    const planned = await planThanksIoBackLayout({
      organizationName: "Everlia Preview Realty",
      agentName: "Jordan Blake",
      phone: "+1 (555) 010-0199",
      email: "jordan.blake@example.com",
      website: "https://example.com",
      hasLogo: true,
      hasHeadshot: true,
      colors: {
        organization: "#30251F",
        agent: "#30251F",
        detail: "#493B32",
      },
    });

    const frontFields: DesignField[] = [
      {
        key: "occasion_heading",
        type: "text",
        x: 80,
        y: 120,
        width: 820,
        fontSize: 56,
        color: "#30251F",
        align: "left",
        fontWeight: "bold",
        maxLines: 3,
      },
    ];

    const { backPng } = await composePostcardArtwork({
      designConfig: defaultDesignConfig(frontFields, planned.fields),
      frontBackgroundUrl: "/templates/design-1/front.png",
      backBackgroundUrl: "/templates/design-1/back.png",
      fieldValues: {
        occasion_heading: "Happy Birthday",
        sender_name: "Jordan Blake",
        phone: "+1 (555) 010-0199",
        email_address: "jordan.blake@example.com",
        website: "https://example.com",
        organization_line: "Everlia Preview Realty",
        scan_to_connect: "Scan to connect",
      },
      qrToken: "glyph-nan-regression",
      backFields: planned.fields,
      layout: planned.composeLayout,
    });

    const websiteField = planned.fields.find((field) => field.key === "website");
    expect(websiteField).toBeTruthy();
    const bandTop = Math.max(0, (websiteField?.y ?? 700) - 4);
    const websiteBand = await sharp(backPng)
      .extract({
        left: 80,
        top: bandTop,
        width: 640,
        height: Math.max(40, Math.ceil((websiteField?.fontSize ?? 26) * 1.6)),
      })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let ink = 0;
    for (let i = 0; i < websiteBand.data.length; i += websiteBand.info.channels) {
      if (
        websiteBand.data[i + 3]! > 40 &&
        websiteBand.data[i]! < 120 &&
        websiteBand.data[i + 1]! < 110
      ) {
        ink += 1;
      }
    }
    expect(ink).toBeGreaterThan(500);
  }, 60_000);
});
