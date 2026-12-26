import { metricGuideCardShapes } from "../pptx/legend-slide";
import fs from "node:fs/promises";
import path from "node:path";
import { buildPictureShapeXml } from "../pptx/embed-image";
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
import { backgroundImage } from "../pptx/shapes";
import {
  buildSimpleTableSlide,
  buildWebsiteSlideRels,
} from "../pptx/website-slides";
import { slideSurfacePalette } from "../pptx/slide-surface-palette";
import {
  performanceMetricCards,
  performanceMetricGuide,
  performanceOverviewPoints,
} from "./design";
import { ptToEmu } from "../pptx/ooxml";
import { chartGeometry, reportRange, type PerformanceReport } from "./model";

/** Shared slide package and fonts; native editable text/tables/charts, bounded pagination. */
export async function renderPerformancePptx(
  data: PerformanceReport,
  theme: "LIGHT" | "DARK",
) {
  const template = await loadTemplate(await loadGa4TemplateBuffer(theme)),
    light = theme === "LIGHT";
  const ink = light ? "102C54" : "F0F5FF",
    muted = light ? "52647D" : "B8C7DD",
    card = light ? "FFFFFF" : "111F35",
    accent = light ? "0D1B2E" : "F6AD55";
  const slides: SlideToInsert[] = [];
  const rels = buildWebsiteSlideRels(template.background.mediaTarget).replace(
    "</Relationships>",
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/performance-section-icon.png"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/performance-source-icon.png"/></Relationships>',
  );
  template.staticFiles.set(
    "ppt/media/performance-section-icon.png",
    await fs.readFile(
      path.join(process.cwd(), "public", "metric-icons", "results.png"),
    ),
  );
  // PNG copies of the dashboard source badges; no React renderer in export routes.
  template.staticFiles.set(
    "ppt/media/performance-source-icon.png",
    await fs.readFile(
      path.join(
        process.cwd(),
        "public",
        data.source === "unified"
          ? "metric-icons/results.png"
          : `report-icons/${data.source}.png`,
      ),
    ),
  );
  const palette = slideSurfacePalette(light);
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
      backgroundImage({ relId: "rId2", ...template.background }),
      text(data.title.toUpperCase(), 36, 20, 700, 20, 10, true, accent),
      roundedCard({
        x: 36,
        y: 56,
        w: 30,
        h: 30,
        fillHex: "111F35",
        strokeHex: palette.cardStroke,
        radiusPt: 7,
      }),
      buildPictureShapeXml({
        id: nextShapeId(),
        name: "Section icon",
        relId: "rId3",
        x: ptToEmu(42),
        y: ptToEmu(62),
        cx: ptToEmu(18),
        cy: ptToEmu(18),
      }),
      text(title, 78, 53, 846, 50, 27, true),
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
  // Keep the wizard background with a quiet, text-first cover.
  resetShapeIdCounter();
  const cover = [
    backgroundImage({ relId: "rId2", ...template.background }),
    text(
      data.source === "unified"
        ? "MONTHLY CLIENT REPORT"
        : data.source === "ga4"
          ? "GOOGLE ANALYTICS REPORT"
          : "GOOGLE SEARCH CONSOLE REPORT",
      48,
      48,
      800,
      30,
      18,
      true,
      accent,
    ),
    text(data.accountName, 48, 108, 850, 115, 38, true),
    text(data.title, 48, 236, 850, 64, 23, false, muted),
    roundedCard({
      x: 48,
      y: 342,
      w: 864,
      h: 142,
      fillHex: card,
      strokeHex: palette.cardStroke,
      radiusPt: 14,
    }),
    text("Reporting period", 70, 358, 810, 26, 16, true, muted),
    text(reportRange(data.current), 70, 391, 810, 32, 24, true),
    text(
      data.source === "unified"
        ? "Source details and coverage inside"
        : `Compared with ${reportRange(data.previous)}`,
      70,
      439,
      810,
      28,
      17,
      false,
      muted,
    ),
  ];
  cover.push(
    buildPictureShapeXml({
      id: nextShapeId(),
      name: "Report source",
      relId: "rId4",
      x: ptToEmu(866),
      y: ptToEmu(43),
      cx: ptToEmu(38),
      cy: ptToEmu(38),
    }),
  );
  cover.push(
    text(
      `${data.propertyName} · ${data.timezone}`,
      48,
      501,
      680,
      24,
      13,
      false,
      muted,
    ),
  );
  if (data.reportBranding?.mode !== "hidden")
    cover.push(
      text(
        data.reportBranding?.mode === "agency"
          ? (data.reportBranding.agencyName ?? "")
          : "NextReport",
        744,
        501,
        168,
        24,
        13,
        false,
        muted,
      ),
    );
  slides.push({ xml: buildBlankSlideXml(cover), rels });
  let shapes: string[];
  const pointSlides = (title: string, overviewPoints: string[]) => {
    for (let offset = 0; offset < overviewPoints.length; offset += 4) {
      shapes = base(title + (offset ? " · continued" : ""));
      overviewPoints.slice(offset, offset + 4).forEach((point, i) => {
        const y = 149 + i * 84;
        shapes.push(
          roundedCard({
            x: 36,
            y,
            w: 888,
            h: 76,
            fillHex: card,
            strokeHex: palette.cardStroke,
            radiusPt: 12,
          }),
          ellipse({
            x: 52,
            y: y + 25,
            d: 26,
            fillHex: light ? "DCEAFF" : "243857",
          }),
          text(String(offset + i + 1), 59, y + 26, 18, 24, 15, true),
          text(point, 94, y + 10, 810, 60, 17),
        );
      });
      push(shapes);
    }
  };
  pointSlides("Performance overview", performanceOverviewPoints(data.summary));
  for (const section of data.sections) {
    // Client notes must survive export in full, including a long recommendation.
    if (data.source === "unified" && /^note\d+$/.test(section.key)) {
      const points = section.rows.flatMap(([value, label]) =>
        performanceOverviewPoints(value + " — " + label),
      );
      pointSlides(section.title, points);
      continue;
    }
    if (section.key === "overview") {
      for (let offset = 0; offset < section.rows.length; offset += 8) {
        const rows = section.rows.slice(offset, offset + 8),
          metrics = performanceMetricCards({ ...section, rows });
        shapes = base(section.title + (offset ? " · continued" : ""));
        metrics.forEach((metric, index) => {
          const x = 36 + (index % 2) * 452,
            y = 149 + Math.floor(index / 2) * 85;
          shapes.push(
            roundedCard({
              x,
              y,
              w: 436,
              h: 76,
              fillHex: card,
              strokeHex: palette.cardStroke,
              radiusPt: 12,
            }),
            buildPictureShapeXml({
              id: nextShapeId(),
              name: "Metric icon",
              relId: "rId3",
              x: ptToEmu(x + 16),
              y: ptToEmu(y + 25),
              cx: ptToEmu(26),
              cy: ptToEmu(26),
            }),
            text(metric.label, x + 56, y + 8, 364, 24, 15, true, muted),
            text(metric.value, x + 56, y + 35, 364, 32, 24, true),
          );
        });
        push(shapes);
      }
    }
    // The matching wizard table surface retains previous values and changes.
    for (let offset = 0; offset < section.rows.length; offset += 8) {
      const n = section.columns.length,
        labelW = n === 2 ? 620 : n === 5 ? 350 : 360,
        widths = [
          labelW,
          ...Array(n - 1).fill(Math.floor((880 - labelW) / (n - 1))),
        ];
      widths[n - 1] += 880 - widths.reduce((sum, value) => sum + value, 0);
      const rows = section.rows
        .slice(offset, offset + 8)
        .map((row) =>
          row.map((value, i) =>
            value.length > (i === 0 ? Math.floor((widths[0] - 16) / 6) : 60)
              ? value.slice(
                  0,
                  i === 0 ? Math.floor((widths[0] - 16) / 6) - 3 : 57,
                ) + "…"
              : value,
          ),
        );
      slides.push({
        xml: buildSimpleTableSlide(
          section.title +
            (section.key === "overview" ? " · period comparison" : "") +
            (section.rows.length > 8 ? ` · ${Math.floor(offset / 8) + 1}` : ""),
          reportRange(data.current),
          section.columns.map((header, i) => ({ header, widthPt: widths[i] })),
          rows,
          template.background,
          palette,
          section.rows
            .slice(offset, offset + 8)
            .some((r, i) => r.some((v, j) => v !== rows[i][j]))
            ? "Long labels are abbreviated; the browser report retains full labels."
            : undefined,
          true,
        ),
        rels,
      });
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
  shapes = base("Metric abbreviation guide");
  shapes.push(
    ...metricGuideCardShapes(
      performanceMetricGuide(data.source).map(([term, explanation]) => ({
        term,
        explanation,
      })),
      light,
      145,
      170,
      156,
    ),
  );
  push(shapes);
  return {
    buffer: await assemblePptx(template, slides),
    slideCount: slides.length,
  };
}
