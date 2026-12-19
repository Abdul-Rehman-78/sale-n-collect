declare module "chartsheet" {
  export type ChartSeriesSpec = {
    ref: string;
    name?: string;
    nameRef?: string;
    color?: string;
    colour?: string;
    xRef?: string;
  };

  export type AddChartSpec = {
    type?: "bar" | "column" | "line" | "pie" | "doughnut" | "area" | "scatter" | "radar";
    title?: string;
    xTitle?: string;
    yTitle?: string;
    categories?: string;
    series: ChartSeriesSpec[];
    sheet?: string;
    anchor?: { col: number; row: number; colOffset?: number; rowOffset?: number };
    width?: number;
    height?: number;
    stacked?: boolean;
    horizontal?: boolean;
    dataLabels?: boolean;
    legend?: false | "r" | "l" | "t" | "b";
    numberFormat?: string;
    gridlines?: boolean;
    gapWidth?: number;
    name?: string;
  };

  export function addChart(
    workbook: Buffer | Uint8Array | ArrayBuffer,
    spec: AddChartSpec
  ): Promise<Buffer>;
}
