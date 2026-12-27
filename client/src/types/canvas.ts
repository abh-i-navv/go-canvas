import { DrawingElement } from "@/app/context/drawing-context";

export interface Point{
    x: number;
    y:number
}

export enum LayerType {
    Text,
    Note,
    Rectangle,
    Ellipse,
    Path,
    None,
    Translate,
    Line,
    Brush,
    Eraser,
    Pan,
    Arrow,
    Diamond
  }

export enum CanvasMode {
    None,
    Pressing,
    SelectionNet,
    Translating,
    Inserting,
    Resizing,
    Brush,
    Panning,
    Rotating,
}

export type XYWH = {
    x: number;
    y: number;
    a?: number;
    b?: number;
    width: number;
    height: number;
  };

  export enum Side {
    Top = 1,
    Bottom = 2,
    Left = 4,
    Right = 8,
  }

export type ResizeHandle =
  | "n"
  | "s"
  | "e"
  | "w"
  | "nw"
  | "ne"
  | "sw"
  | "se"
  | "line-start"
  | "line-end";

export type CanvasState =
    | {
        mode: CanvasMode.None;
        layerType?:
          | LayerType.Ellipse
          | LayerType.Rectangle
          | LayerType.Text
          | LayerType.Note
          | LayerType.None
          | LayerType.Translate
          | LayerType.Line
          | LayerType.Brush
          | LayerType.Eraser
          | LayerType.Pan
          | LayerType.Arrow
          | LayerType.Diamond;
        current? : Point
      }
    | {
        mode: CanvasMode.Pressing;
        origin: Point;
      }
    | {
        mode: CanvasMode.SelectionNet;
        origin: Point;
        current?: Point;
      }
    | {
        mode: CanvasMode.Translating;
        current: Point | XYWH;
        id?: string;
        element: DrawingElement;
        elements?: DrawingElement[];
      }
    | {
        mode: CanvasMode.Inserting;
        layerType:
          | LayerType.Ellipse
          | LayerType.Rectangle
          | LayerType.Text
          | LayerType.Note
          | LayerType.Line
          | LayerType.Brush
          | LayerType.Eraser
          | LayerType.Arrow
          | LayerType.Diamond;
        current?: Point | Point[] | any;
      }
    | {
        mode: CanvasMode.Resizing;
        initialBounds: XYWH;
        corner?: Side;
        handle: ResizeHandle;
        origin: Point;
        element: DrawingElement;
        elements?: DrawingElement[];
      }
    | {
        mode: CanvasMode.Brush;
      }
    | {
        mode: CanvasMode.Panning;
        origin: Point;
        initialCamera: Point;
      }
    | {
        mode: CanvasMode.Rotating;
        center: Point;
        startAngle: number;
        initialRotation: number;
        element: DrawingElement;
        elements?: DrawingElement[];
      };

export type shapeType = "rectangle" | "line" | "ellipse"