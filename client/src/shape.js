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

    arrow(x1,y1,x2,y2,options,dimensions,id){
      if(!this.ctx){
        return
      }
      this.x1 = x1
      this.x2 = x2
      this.y1 = y1
      this.y2 = y2

      this.type = "arrow"
      this.style(options)

      let config = {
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
      this.ctx.beginPath()
      this.ctx.moveTo(x1, y1)
      this.ctx.lineTo(x2, y2)

      const len = Math.hypot(x2 - x1, y2 - y1)
      if (len > 4) {
        const angle = Math.atan2(y2 - y1, x2 - x1)
        const headLen = Math.max(10, Math.min(22, len * 0.28))
        const spread = Math.PI / 6.5
        this.ctx.moveTo(x2, y2)
        this.ctx.lineTo(x2 - headLen * Math.cos(angle - spread), y2 - headLen * Math.sin(angle - spread))
        this.ctx.moveTo(x2, y2)
        this.ctx.lineTo(x2 - headLen * Math.cos(angle + spread), y2 - headLen * Math.sin(angle + spread))
      }
      this.ctx.stroke()
      this.ctx.restore()

      return {
        id: id || this.idGen(),
        x1: this.x1,
        y1: this.y1,
        x2: this.x2,
        y2: this.y2,
        type: this.type,
        dimensions: config,
        options: (options ? options : this.options)
      }
    }

    rectangle(x,y,w,h,options,dimensions, id){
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

      this.ctx.restore()

      const ele = {
        id: id || this.idGen(),
        type: this.type,
        dimensions: config,
        options: (options ? options : this.options),
      }
    
      return ele
    }

   
    ellipse(x,y,w,h,options,dimensions,id){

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

      this.ctx.restore()
      const ele = {
        id: id || this.idGen(),
        type: this.type,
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
                  const rect = this.rectangle(el.dimensions.x,el.dimensions.y,el.dimensions.w,el.dimensions.h,el.options,el.dimensions,el.id)
                  return rect
                case "line":
                  const line = this.line(el.x1,el.y1,el.x2,el.y2,el.options,el.dimensions, el.id)
                  return line  
                case "arrow":
                  const arrow = this.arrow(el.x1,el.y1,el.x2,el.y2,el.options,el.dimensions, el.id)
                  return arrow
                case "ellipse":
                  const ellipse = this.ellipse(el.dimensions.x,el.dimensions.y,el.dimensions.w,el.dimensions.h,el.options,el.dimensions,el.id)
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