import { getPathData } from "./lib/utils";

export class Shape {

    idGen(){
      var randLetter = String.fromCharCode(65 + Math.floor(Math.random() * 26));
      return randLetter + Date.now();
    }

    constructor(ctx,options) {
      this.ctx = ctx;
      this.options = options
      this.elements = new Map()
      this.m = [1,0,0,1,0,0]
      // this.ctx.transform(this.m[0],this.m[1],this.m[2],this.m[3],this.m[4],this.m[5])
    }

    getElements(){
      return this.elements
    }

    setElements(elements){
      this.elements = elements
    }

    style(options){
      if(!this.ctx){
        return
      }
      if(options){
        for (let [key, value] of Object.entries(options)) {
          if(key in this.ctx){
            this.ctx[key] = value
          }
        }
      }
    }

    line(x1,y1,x2,y2,options,dimensions,id){
      
      if(!this.ctx){
        return
      }
      this.x1 = x1
      this.x2 = x2
      this.y1 = y1
      this.y2 = y2

      this.type = "line"
      this.style(options)

      let config= {
        x: Math.min(x1,x2),
        y: Math.min(y1,y2),
        w: Math.abs(x2-x1),
        h: Math.abs(y2-y1)
      }

      this.ctx.save()

      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY

      }

      
      this.ctx.lineCap = "round"
      this.ctx.lineJoin = "round"
      this.ctx.beginPath();
      this.ctx.moveTo(x1, y1);
      this.ctx.lineTo(x2, y2);
      this.ctx.stroke()

      this.ctx.restore()

      const ele =  {
        id: id || this.idGen(),
        x1:this.x1,
        y1: this.y1,
        x2:this.x2,
        y2:this.y2,
        type: this.type,
        dimensions: config,
        options: (options ? options : this.options)
      }

      return ele
      
    }

    arrow(x1,y1,x2,y2,options,dimensions,id,points){
      if(!this.ctx){
        return
      }
      this.x1 = x1
      this.x2 = x2
      this.y1 = y1
      this.y2 = y2

      this.type = "arrow"
      this.style(options)

      const pts = points && points.length >= 2 ? points : [{x: x1, y: y1}, {x: x2, y: y2}]
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const p of pts) {
        if (p.x < minX) minX = p.x
        if (p.y < minY) minY = p.y
        if (p.x > maxX) maxX = p.x
        if (p.y > maxY) maxY = p.y
      }

      let config = {
        x: minX,
        y: minY,
        w: Math.max(0, maxX - minX),
        h: Math.max(0, maxY - minY)
      }

      this.ctx.save()

      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY
      }

      this.ctx.lineCap = "round"
      this.ctx.lineJoin = "round"
      this.ctx.beginPath()
      this.ctx.moveTo(pts[0].x, pts[0].y)

      if (pts.length === 2) {
        this.ctx.lineTo(pts[1].x, pts[1].y)
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const prev = pts[i - 1]
          const curr = pts[i]
          const next = pts[i + 1]
          const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y)
          const d2 = Math.hypot(next.x - curr.x, next.y - curr.y)
          const radius = Math.min(12, d1 / 2, d2 / 2)
          if (radius > 1) {
            this.ctx.arcTo(curr.x, curr.y, next.x, next.y, radius)
          } else {
            this.ctx.lineTo(curr.x, curr.y)
          }
        }
        const last = pts[pts.length - 1]
        this.ctx.lineTo(last.x, last.y)
      }

      this.ctx.stroke()

      const arrowEnd = options?.arrowEnd || "arrow"
      const tail = pts[pts.length - 2]
      const tip = pts[pts.length - 1]
      const len = Math.hypot(tip.x - tail.x, tip.y - tail.y)
      if (len > 4 && arrowEnd !== "none") {
        const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x)
        const headLen = Math.max(7, Math.min(12, len * 0.25))
        const spread = Math.PI / 6.5

        if (arrowEnd === "arrow") {
          this.ctx.beginPath()
          this.ctx.moveTo(tip.x, tip.y)
          this.ctx.lineTo(tip.x - headLen * Math.cos(angle - spread), tip.y - headLen * Math.sin(angle - spread))
          this.ctx.moveTo(tip.x, tip.y)
          this.ctx.lineTo(tip.x - headLen * Math.cos(angle + spread), tip.y - headLen * Math.sin(angle + spread))
          this.ctx.stroke()
        } else if (arrowEnd === "triangle") {
          this.ctx.beginPath()
          this.ctx.moveTo(tip.x, tip.y)
          this.ctx.lineTo(tip.x - headLen * Math.cos(angle - spread), tip.y - headLen * Math.sin(angle - spread))
          this.ctx.lineTo(tip.x - headLen * Math.cos(angle + spread), tip.y - headLen * Math.sin(angle + spread))
          this.ctx.closePath()
          this.ctx.fillStyle = this.ctx.strokeStyle
          this.ctx.fill()
          this.ctx.stroke()
        } else if (arrowEnd === "diamond") {
          const dLen = headLen * 0.55
          const dWidth = headLen * 0.36
          const midX = tip.x - dLen * Math.cos(angle)
          const midY = tip.y - dLen * Math.sin(angle)
          const backX = tip.x - 2 * dLen * Math.cos(angle)
          const backY = tip.y - 2 * dLen * Math.sin(angle)
          this.ctx.beginPath()
          this.ctx.moveTo(tip.x, tip.y)
          this.ctx.lineTo(midX - dWidth * Math.sin(angle), midY + dWidth * Math.cos(angle))
          this.ctx.lineTo(backX, backY)
          this.ctx.lineTo(midX + dWidth * Math.sin(angle), midY - dWidth * Math.cos(angle))
          this.ctx.closePath()
          this.ctx.fillStyle = this.ctx.strokeStyle
          this.ctx.fill()
          this.ctx.stroke()
        } else if (arrowEnd === "circle") {
          const r = Math.max(3, Math.min(4.5, headLen * 0.32))
          const cx = tip.x - r * Math.cos(angle)
          const cy = tip.y - r * Math.sin(angle)
          this.ctx.beginPath()
          this.ctx.arc(cx, cy, r, 0, Math.PI * 2)
          this.ctx.fillStyle = this.ctx.strokeStyle
          this.ctx.fill()
          this.ctx.stroke()
        } else if (arrowEnd === "bar") {
          const halfBar = headLen * 0.45
          this.ctx.beginPath()
          this.ctx.moveTo(tip.x - halfBar * Math.sin(angle), tip.y + halfBar * Math.cos(angle))
          this.ctx.lineTo(tip.x + halfBar * Math.sin(angle), tip.y - halfBar * Math.cos(angle))
          this.ctx.stroke()
        }
      }
      this.ctx.restore()

      return {
        id: id || this.idGen(),
        x1: this.x1,
        y1: this.y1,
        x2: this.x2,
        y2: this.y2,
        points: points && points.length >= 2 ? points : undefined,
        type: this.type,
        dimensions: config,
        options: (options ? options : this.options)
      }
    }

    drawShapeLabel(x, y, w, h, text, options){
      if (!text || !this.ctx || Math.abs(w) < 16 || Math.abs(h) < 16) {
        return
      }
      this.ctx.save()
      this.ctx.fillStyle = options?.strokeStyle || "#18181b"
      this.ctx.font = "500 15px ui-sans-serif, system-ui, -apple-system, sans-serif"
      this.ctx.textAlign = "center"
      this.ctx.textBaseline = "middle"
      const lines = String(text).split("\n")
      const lineHeight = 19
      const startY = y + h / 2 - ((lines.length - 1) * lineHeight) / 2
      const maxWidth = Math.max(20, Math.abs(w) - 16)
      for (let i = 0; i < lines.length; i++) {
        this.ctx.fillText(lines[i], x + w / 2, startY + i * lineHeight, maxWidth)
      }
      this.ctx.restore()
    }

    rectangle(x,y,w,h,options,dimensions, id, text){
      if(!this.ctx || x === undefined || x === null || y === undefined || y === null){
        return;
      }

      let config= {
        x: x,
        y: y,
        w: w,
        h: h          
      }

      this.style(options)

      this.ctx.save()
      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY

      }

      this.type = "rectangle"
      
      const cornerRadius = Math.min(12, Math.abs(w) * 0.2, Math.abs(h) * 0.2)
      this.ctx.lineCap = "round"
      this.ctx.lineJoin = "round"
      this.ctx.beginPath()
      this.ctx.roundRect(x, y, w, h, cornerRadius)
      if (options?.fillColor && options.fillColor !== "transparent") {
        this.ctx.fillStyle = options.fillColor
        this.ctx.fill()
      }
      this.ctx.stroke()

      this.drawShapeLabel(x, y, w, h, text, options)

      this.ctx.restore()

      const ele = {
        id: id || this.idGen(),
        type: this.type,
        text: text || undefined,
        dimensions: config,
        options: (options ? options : this.options),
      }
    
      return ele
    }

    diamond(x,y,w,h,options,dimensions,id,text){
      if(!this.ctx || x === undefined || x === null || y === undefined || y === null){
        return;
      }

      let config = {
        x: x,
        y: y,
        w: w,
        h: h
      }

      this.style(options)
      this.ctx.save()
      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY
      }

      this.type = "diamond"
      const cx = x + w / 2
      const cy = y + h / 2

      this.ctx.lineCap = "round"
      this.ctx.lineJoin = "round"
      this.ctx.beginPath()
      this.ctx.moveTo(cx, y)
      this.ctx.lineTo(x + w, cy)
      this.ctx.lineTo(cx, y + h)
      this.ctx.lineTo(x, cy)
      this.ctx.closePath()
      if (options?.fillColor && options.fillColor !== "transparent") {
        this.ctx.fillStyle = options.fillColor
        this.ctx.fill()
      }
      this.ctx.stroke()

      this.drawShapeLabel(x, y, w, h, text, options)

      this.ctx.restore()

      return {
        id: id || this.idGen(),
        type: this.type,
        text: text || undefined,
        dimensions: config,
        options: (options ? options : this.options),
      }
    }

   
    ellipse(x,y,w,h,options,dimensions,id,text){

      if(!this.ctx || x === undefined || x === null || y === undefined || y === null){
        return;
      }

      let config= {
        x: x,
        y: y,
        w: w,
        h: h          
      }

      this.type = "ellipse"
      this.ctx.save()
      
      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY

      }

      this.style(options)


      this.ctx.lineCap = "round"
      this.ctx.lineJoin = "round"
      this.ctx.beginPath()
      this.ctx.ellipse((x+ (x+w))/2, (y+(y+h))/2, Math.max(0.5, Math.abs(w/2)), Math.max(0.5, Math.abs(h/2)), 0, 0,2 * Math.PI,)
      if (options?.fillColor && options.fillColor !== "transparent") {
        this.ctx.fillStyle = options.fillColor
        this.ctx.fill()
      }
      this.ctx.stroke()

      this.drawShapeLabel(x, y, w, h, text, options)

      this.ctx.restore()
      const ele = {
        id: id || this.idGen(),
        type: this.type,
        text: text || undefined,
        dimensions: config,
        options: (options ? options : this.options)
      }

      return ele

    }

    textBox(x,y,w,h,text,options,dimensions,id,fontSize){
      this.type = "text"
      this.text = text
      this.x = x
      this.y = y

      const effectiveFontSize = fontSize || (h && h > 0 ? h : 40)
      const measuredFallback = text ? text.length * effectiveFontSize * 0.6 : 0
      w = w ? w : measuredFallback

      let config= {
        x: x,
        y: y,
        w: w ,
        h: h || effectiveFontSize       
      }

      this.ctx.save()
      if(options){
        this.ctx.fillStyle = options.strokeStyle
      }

      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY

      }

      this.ctx.textBaseline = "top"
      this.ctx.font = `${effectiveFontSize}px serif`
      
      this.ctx.fillText(text,x,y)
      
      this.ctx.restore()

      const ele = {
        id: id || this.idGen(),
        text: this.text,
        fontSize: effectiveFontSize,
        type : this.type,
        dimensions: config,
        options: (options ? options : this.options)
      }

      return ele
    }

    brush(x,y,w,h,points,options,dimensions,id){

      let config= {
        x: x,
        y: y,
        w: w,
        h: h          
      }
      
      this.type = "brush"
      if (!Shape.brushPathCache) {
        Shape.brushPathCache = new WeakMap()
      }
      let p = points ? Shape.brushPathCache.get(points) : null
      if (!p) {
        const path = getPathData(points, options)
        p = new Path2D(path)
        if (points) {
          Shape.brushPathCache.set(points, p)
        }
      }
      this.ctx.save()

      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY

      }

      // this.style(options)
      if(options){
        this.ctx.fillStyle = options.strokeStyle
      }
      

      this.ctx.fill(p)

      const ele ={
        id: id || this.idGen(),
        points: points,
        type: this.type,
        dimensions: config,
        options: (options ? options : this.options)
      }
      this.ctx.restore()
      
      return ele
    }
    eraser(x,y,w,h,points,options,dimensions,id){

      let config= {
        x: x,
        y: y,
        w: w,
        h: h          
      }
      
      this.type = "eraser"
      const path = getPathData(points,options)

      let p = new Path2D(path)
      this.ctx.save()

      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY

      }

      // this.style(options)
      if(options){
        this.ctx.fillStyle = options.strokeStyle
      }
      

      this.ctx.fill(p)

      const ele ={
        id: id || this.idGen(),
        points: points,
        type: this.type,
        dimensions: config,
        options: (options ? options : this.options)
      }
      this.ctx.restore()
      
      return ele
    }

    img(x,y,w,h,image,dimensions,id){
      if(!this.ctx || x === undefined || x === null || y === undefined || y === null || !image){
        return;
      }

      let config= {
        x: x,
        y: y,
        w: w,
        h: h          
      }

      this.ctx.save()
      if(dimensions && (dimensions.offsetX || dimensions.offsetY)){
        this.ctx.translate(dimensions.offsetX,dimensions.offsetY)
        config.x += dimensions.offsetX
        config.y += dimensions.offsetY

      }

      this.type = "image"

      let imageSrc = typeof image === "string" ? image : image.src
      let drawable = null

      if (typeof image === "string") {
        if (!Shape.imageCache) {
          Shape.imageCache = new Map()
        }
        const cached = Shape.imageCache.get(image)
        if (cached && cached.complete) {
          drawable = cached
        } else if (!cached && typeof Image !== "undefined") {
          const imgEl = new Image()
          imgEl.onload = () => {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("canvas-image-loaded"))
            }
          }
          imgEl.src = image
          Shape.imageCache.set(image, imgEl)
        }
      } else {
        drawable = image
      }

      if (drawable) {
        this.ctx.drawImage(drawable, x, y, w, h)
      }

      this.ctx.restore()

      const ele = {
        id: id || this.idGen(),
        type: this.type,
        dimensions: config,
        image: imageSrc
      }
    
      return ele
    }

    draw(elements, dimmedIds, hiddenIds){
      if(!elements || elements.size <=0 ){
        return
      }

      elements.forEach((el, key) => {
        if(!el || (hiddenIds && hiddenIds.has(el.id))){
              return
            }
            const isDimmed = dimmedIds && dimmedIds.has(el.id)
            const hasRotation = Boolean(el.rotation)
            if (isDimmed || hasRotation) {
              this.ctx.save()
              if (isDimmed) {
                this.ctx.globalAlpha = 0.25
              }
              if (hasRotation) {
                const ox = el.dimensions?.offsetX || 0
                const oy = el.dimensions?.offsetY || 0
                let cx = (el.dimensions?.x || 0) + ox + (el.dimensions?.w || 0) / 2
                let cy = (el.dimensions?.y || 0) + oy + (el.dimensions?.h || 0) / 2
                if ((el.type === "line" || el.type === "arrow") && el.x1 !== undefined && el.x2 !== undefined) {
                  cx = (el.x1 + el.x2) / 2 + ox
                  cy = (el.y1 + el.y2) / 2 + oy
                }
                this.ctx.translate(cx, cy)
                this.ctx.rotate(el.rotation)
                this.ctx.translate(-cx, -cy)
              }
            }
            try {
              const shape = el.type
      
              switch(shape){
                case "rectangle":
                  const rect = this.rectangle(el.dimensions.x,el.dimensions.y,el.dimensions.w,el.dimensions.h,el.options,el.dimensions,el.id,el.text)
                  return rect
                case "diamond":
                  const diamond = this.diamond(el.dimensions.x,el.dimensions.y,el.dimensions.w,el.dimensions.h,el.options,el.dimensions,el.id,el.text)
                  return diamond
                case "line":
                  const line = this.line(el.x1,el.y1,el.x2,el.y2,el.options,el.dimensions, el.id)
                  return line  
                case "arrow":
                  const arrow = this.arrow(el.x1,el.y1,el.x2,el.y2,el.options,el.dimensions, el.id, el.points)
                  return arrow
                case "ellipse":
                  const ellipse = this.ellipse(el.dimensions.x,el.dimensions.y,el.dimensions.w,el.dimensions.h,el.options,el.dimensions,el.id,el.text)
                  return ellipse
                case "text":
                  const text = this.textBox(el.dimensions.x,el.dimensions.y,el.dimensions.w,el.dimensions.h,el.text,el.options,el.dimensions,el.id,el.fontSize)
                  return text
                case "brush":
                  const brush = this.brush(el.dimensions.x, el.dimensions.y, el.dimensions.w, el.dimensions.h, el.points, el.options,el.dimensions,el.id)
                  return brush
                case "eraser":
                  const eraser = this.eraser(el.dimensions.x, el.dimensions.y, el.dimensions.w, el.dimensions.h, el.points, el.options,el.dimensions,el.id)
                return eraser
                case "image":
                  const image = this.img(el.dimensions.x, el.dimensions.y, el.dimensions.w, el.dimensions.h, el.image,el.dimensions,el.id)
                return image
                
                default:
                  return
              }
            } finally {
              if (isDimmed || hasRotation) {
                this.ctx.restore()
              }
            }


      });
    }

    move(element, x, y){

      this.ctx.save()
      this.draw([element])
      this.ctx.restore()

    }

    scale(element,x,y){
      this.ctx.save()

      this.ctx.transform(0.5,0,0,1,0,0)

      const temp = this.draw([element])

      this.ctx.restore()
    }


}