import {
  loadTemplate,
  assemblePptx,
  type SlideToInsert,
} from "../pptx/package";
import { loadGa4TemplateBuffer } from "../pptx/templates";
import {
  rectangle,
  roundedCard,
  textBox,
  buildBlankSlideXml,
  resetShapeIdCounter,
  nextShapeId,
  ellipse,
} from "../pptx/shapes";
import { ptToEmu } from "../pptx/ooxml";
import { preparedByCoverLine } from "../report-branding";
import {
  chartGeometry,
  reportRange,
  reportCapturedAt,
  type PerformanceReport,
} from "./model";

/** Shared slide package and fonts; native editable text/tables/charts, bounded pagination. */
export async function renderPerformancePptx(
  data: PerformanceReport,
  theme: "LIGHT" | "DARK",
) {
  const template = await loadTemplate(await loadGa4TemplateBuffer(theme)),
    light = theme === "LIGHT";
  const ink = light ? "102C54" : "F0F5FF",
    muted = light ? "52647D" : "B8C7DD",
    bg = light ? "F4F8FF" : "122033",
    card = light ? "FFFFFF" : "1D3048",
    accent = light ? "2563EB" : "8BB4FF";
  const slides: SlideToInsert[] = [];
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout2.xml"/></Relationships>';
  const text = (
    text: string,
    x: number,
    y: number,
    w: number,
    h: number,
    sizePt = 15,
    bold = false,
    colorHex = ink,
  ) =>
    textBox({
      text,
      x,
      y,
      w,
      h,
      sizePt,
      bold,
      colorHex,
      align: "l",
      clipOverflow: true,
      fontFamily: "Poppins",
    });
  const base = (title: string) => {
    resetShapeIdCounter();
    return [
      rectangle({ x: 0, y: 0, w: 960, h: 540, fillHex: bg }),
      text(data.title.toUpperCase(), 36, 20, 700, 20, 10, true, accent),
      text(title, 36, 53, 888, 50, 27, true),
      text(
        `${reportRange(data.current)}  |  ${data.timezone}`,
        36,
        108,
        888,
        22,
        12,
        false,
        muted,
      ),
    ];
  };
  const push = (shapes: string[]) => {
    shapes.push(
      text(
        `${data.accountName}  ·  ${slides.length + 1}`,
        36,
        510,
        888,
        20,
        10,
        false,
        muted,
      ),
    );
    slides.push({ xml: buildBlankSlideXml(shapes), rels });
  };
  let shapes = base(data.title);
  shapes.push(
    text(
      data.accountName.length > 120
        ? data.accountName.slice(0, 117) + "…"
        : data.accountName,
      36,
      175,
      888,
      85,
      data.accountName.length > 45 ? 24 : 34,
      true,
    ),
    text(data.propertyName, 36, 254, 888, 50, 16, false, muted),
    text(`Compared with ${reportRange(data.previous)}`, 36, 324, 888, 30, 17),
    text(
      preparedByCoverLine(
        data.reportBranding ?? { mode: "nextreport", agencyName: null },
      ) ?? "",
      36,
      400,
      888,
      35,
      15,
      false,
      muted,
    ),
  );
  push(shapes);
  shapes = base("Performance summary");
  shapes.push(
    roundedCard({
      x: 36,
      y: 155,
      w: 888,
      h: 325,
      fillHex: card,
      strokeHex: light ? "D7E3F3" : "3B526F",
      radiusPt: 14,
    }),
    text(data.summary, 58, 177, 844, 275, 19),
  );
  push(shapes);
  for (const section of data.sections) {
    for (let offset = 0; offset < section.rows.length; offset += 8) {
      shapes = base(
        section.title +
          (section.rows.length > 8 ? ` · ${Math.floor(offset / 8) + 1}` : ""),
      );
      const n = section.columns.length,
        labelW = n === 2 ? 650 : n === 5 ? 400 : 390,
        widths = [labelW, ...Array(n - 1).fill((888 - labelW) / (n - 1))];
      let x = 36;
      section.columns.forEach((c, i) => {
        shapes.push(text(c, x + 8, 150, widths[i] - 16, 30, 12, true, accent));
        x += widths[i];
      });
      section.rows.slice(offset, offset + 8).forEach((row, i) => {
        const y = 186 + i * 37;
        shapes.push(
          rectangle({
            x: 36,
            y,
            w: 888,
            h: 36,
            fillHex: i % 2 === 0 ? card : bg,
          }),
        );
        let cx = 36;
        row.forEach((c, j) => {
          const label = c.length > 125 ? c.slice(0, 122) + "…" : c;
          shapes.push(
            text(
              label,
              cx + 8,
              y + 4,
              widths[j] - 16,
              30,
              j === 0 ? 10.5 : 11.5,
            ),
          );
          cx += widths[j];
        });
      });
      push(shapes);
    }
  }
  if (data.trend) {
    for (
      let seriesIndex = 0;
      seriesIndex < data.trend.series.length;
      seriesIndex++
    ) {
      const s = data.trend.series[seriesIndex],
        lineColor = light ? s.color : seriesIndex === 0 ? "8BB4FF" : "C1A5FF",
        geometry = chartGeometry(data.trend.points, seriesIndex, 800, 260);
      shapes = base(`Daily ${s.label.toLowerCase()}`);
      shapes.push(
        roundedCard({
          x: 36,
          y: 149,
          w: 888,
          h: 338,
          fillHex: card,
          strokeHex: light ? "D7E3F3" : "3B526F",
          radiusPt: 12,
        }),
      );
      for (let tick = 0; tick <= 4; tick++) {
        const y = 185 + tick * 65;
        shapes.push(
          rectangle({
            x: 95,
            y,
            w: 800,
            h: 0.5,
            fillHex: light ? "E0E7F0" : "3B526F",
          }),
          text(
            new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(
              (geometry.max * (4 - tick)) / 4,
            ),
            42,
            y - 8,
            48,
            20,
            10,
            false,
            muted,
          ),
        );
      }
      for (const segment of geometry.segments) {
        if (segment.length === 1) {
          shapes.push(
            ellipse({
              x: 95 + segment[0].x - 2,
              y: 185 + segment[0].y - 2,
              d: 4,
              fillHex: lineColor,
            }),
          );
          continue;
        }
        const id = nextShapeId(),
          path = segment
            .map(
              (p, i) =>
                `${i === 0 ? "<a:moveTo>" : "<a:lnTo>"}<a:pt x="${Math.round(p.x * 12700)}" y="${Math.round(p.y * 12700)}"/>${i === 0 ? "</a:moveTo>" : "</a:lnTo>"}`,
            )
            .join("");
        shapes.push(
          `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Daily trend"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${ptToEmu(95)}" y="${ptToEmu(185)}"/><a:ext cx="${ptToEmu(800)}" cy="${ptToEmu(260)}"/></a:xfrm><a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${ptToEmu(800)}" h="${ptToEmu(260)}" fill="none">${path}</a:path></a:pathLst></a:custGeom><a:noFill/><a:ln w="25400"><a:solidFill><a:srgbClr val="${lineColor}"/></a:solidFill></a:ln></p:spPr></p:sp>`,
        );
      }
      shapes.push(
        text(data.current.startIso, 95, 451, 300, 20, 11, false, muted),
        text(data.current.endIso, 790, 451, 110, 20, 11, false, muted),
        text(
          "Missing days appear as gaps. Each metric has its own scale.",
          95,
          472,
          800,
          18,
          10,
          false,
          muted,
        ),
      );
      push(shapes);
    }
  }
  for (let offset = 0; offset < data.warnings.length; offset += 5) {
    shapes = base("About this report");
    shapes.push(
      text(
        `Data captured ${reportCapturedAt(data.checkedAt, data.timezone)} · ${data.propertyName}`,
        36,
        150,
        888,
        45,
        12,
        false,
        muted,
      ),
    );
    data.warnings
      .slice(offset, offset + 5)
      .forEach((warning, i) =>
        shapes.push(text(warning, 36, 210 + i * 54, 888, 49, 12)),
      );
    push(shapes);
  }
  return {
    buffer: await assemblePptx(template, slides),
    slideCount: slides.length,
  };
}
