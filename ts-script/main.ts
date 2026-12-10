import {TileMap, TILE_TYPE} from "./map";
import {Player, Intersection, Point, ONE_DEG_TO_RAD} from "./player";

type Texture = {
    pixels: Uint8ClampedArray,
    width: number,
    height: number
}

let shouldDebug = true;

async function loadShaderSource(filePath: string): Promise<string>{
    const response = await fetch(filePath); 
    if (!response.ok){
        throw new Error("File retrieval error");
    }
    return response.text();
}

function getDefaultWallTexture(): Texture{
    let magenta = [255, 0, 255, 255];
    let black = [0, 0, 0, 255];
    let mixColor = [
        [magenta, black],
        [black, magenta]
    ];
    return {
        pixels: new Uint8ClampedArray(mixColor.flat(Infinity) as number[]),
        width: 2,
        height: 2
    };
}

function loadWallTexture(filePath: string): void{
    function isPowerOf2(val: number){
        return (val & (val - 1)) === 0; // clever bitwise trick thanks to www.geeksforgeeks.org/dsa/program-to-find-whether-a-given-number-is-power-of-2/#approach-4-using-and-operator-o1-time-and-o1-space
    }

    let image = new Image();
    image.onload = async () => {
        let hasProperDimensions = isPowerOf2(image.width) && isPowerOf2(image.height);
        if (!hasProperDimensions){
            console.error("image dimensions are not power of 2");
            return;
        }
        let offscreenCanvas = new OffscreenCanvas(image.width, image.height);
        let ctx = offscreenCanvas.getContext("2d");
        if (!(ctx instanceof OffscreenCanvasRenderingContext2D)){
            throw new TypeError("context not of type CanvasRenderingContext2D");
        }
        ctx.drawImage(image, 0, 0, image.width, image.height);
        let newWallTexture: Texture = {
            pixels: ctx.getImageData(0, 0, image.width, image.height, {
                pixelFormat: "rgba-unorm8"
            }).data as Uint8ClampedArray,
            width: image.width,
            height: image.height
        };
        wallTexture = newWallTexture;
    }
    image.src = filePath;
}

function getFullShaderProgram(gl: WebGLRenderingContext, vertexSource: string, fragmentSource: string){
    let shadersInfo: Array<{type: GLenum, src: string}>= [
        {type: gl.VERTEX_SHADER, src: vertexSource},
        {type: gl.FRAGMENT_SHADER, src: fragmentSource}
    ];

    const PROGRAM = gl.createProgram();
    for (const {type, src} of shadersInfo){
        const SHADER = gl.createShader(type);
        if (!(SHADER instanceof WebGLShader)){
            throw new TypeError("shader not of type WebGLShader");
        }
        gl.shaderSource(SHADER, src);
        gl.compileShader(SHADER);

        if (!(gl.getShaderParameter(SHADER, gl.COMPILE_STATUS) as GLboolean)){
            throw new Error(gl.getShaderInfoLog(SHADER) ?? "Compilation failed but no error message provided :(");
        }

        gl.attachShader(PROGRAM, SHADER);
    }

    gl.linkProgram(PROGRAM);
    if (!(gl.getProgramParameter(PROGRAM, gl.LINK_STATUS) as GLboolean)){
        throw new Error(gl.getProgramInfoLog(PROGRAM) ?? "Linking failed but no error message provided :(");
    }
    return PROGRAM;
}

function drawWalls(wallCoordinates: Array<[number, number]>, gl: WebGLRenderingContext, program: WebGLProgram){
    let tileCoordinates = wallCoordinates.map(
        ([x, y]) => {
            let bottomLeft = [x, y];
            let bottomRight = [x + 1, y];
            let topLeft = [x, y + 1];
            let topRight = [x + 1, y + 1];
            return [
                bottomLeft,
                bottomRight,
                topLeft,
                bottomRight,
                topRight,
                topLeft
            ];
        }
    ).flat(Infinity) as number[];

    const POSITION_BUFFER = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, POSITION_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tileCoordinates), gl.STATIC_DRAW);

    const aPosition = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 2 * Float32Array.BYTES_PER_ELEMENT, 0);

    let colors = new Array(tileCoordinates.length).fill([1.0, 0.0, 0.0]).flat();
    const COLOR_BUFFER = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, COLOR_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW);

    const colorHandle = gl.getAttribLocation(program, "aColor");
    gl.enableVertexAttribArray(colorHandle);
    gl.vertexAttribPointer(colorHandle, 3, gl.FLOAT, false, 3 * Float32Array.BYTES_PER_ELEMENT, 0);

    gl.drawArrays(gl.TRIANGLES, 0, tileCoordinates.length / 2);
}

function drawPlayer(gl: WebGLRenderingContext, program: WebGLProgram, player: Player){
    let playerVertices = player.getVertices();

    const VERTEX_BUFFER = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, VERTEX_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(playerVertices), gl.STATIC_DRAW);

    const aPosition = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 2 * Float32Array.BYTES_PER_ELEMENT, 0);

    let colors = new Array(playerVertices.length).fill([0.0, 0.0, 1.0]).flat();
    const COLOR_BUFFER = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, COLOR_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW);

    const colorHandle = gl.getAttribLocation(program, "aColor");
    gl.enableVertexAttribArray(colorHandle);
    gl.vertexAttribPointer(colorHandle, 3, gl.FLOAT, false, 3 * Float32Array.BYTES_PER_ELEMENT, 0);

    gl.drawArrays(gl.LINE_LOOP, 0, 3);
}

function drawPoint(gl: WebGLRenderingContext, program: WebGLProgram, point: [number, number]){
    const VERTEX_BUFFER = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, VERTEX_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(point), gl.STATIC_DRAW);

    const aPosition = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 2 * Float32Array.BYTES_PER_ELEMENT, 0);

    let colors = new Array(point.length).fill([0.0, 0.0, 1.0]).flat();
    const COLOR_BUFFER = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, COLOR_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW);

    const aColor = gl.getAttribLocation(program, "aColor");
    gl.enableVertexAttribArray(aColor);
    gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 3 * Float32Array.BYTES_PER_ELEMENT, 0);

    gl.drawArrays(gl.POINTS, 0, 1);
}

function getTextureCoordinates(intersection: Intersection, nextIntersection: Intersection){
    type Operation = (val: number) => number;
    function getIdentity(val: number){
        return val;
    }
    function getNegated(val: number){
        return -val;
    }

    let uOperation: Operation;
    if (intersection.isBoundaryHorizontal){
        uOperation = intersection.isUp ? getIdentity : getNegated;
    }
    else{
        uOperation = intersection.isLeft ? getIdentity : getNegated;
    }

    let bottomLeft = [uOperation(intersection.otherCoordinate), 0.0];
    let bottomRight = [uOperation(nextIntersection.otherCoordinate), 0.0];
    let topRight = [uOperation(nextIntersection.otherCoordinate), 1.0];
    let topLeft = [uOperation(intersection.otherCoordinate), 1.0];

    return [
        bottomLeft,
        bottomRight,
        topRight,
        topLeft
    ];
}

function getAngleBetween(intersection: Point, corner: Point, playerPos: Point){
    let vec1 = playerPos.map((coord, i) => intersection[i] - coord);
    let vec2 = playerPos.map((coord, i) => corner[i] - coord);

    let numerator = vec1[0] * vec2[0] + vec1[1] * vec2[1];
    let denominator = Math.hypot(...vec1) * Math.hypot(...vec2);
    return Math.acos(numerator / denominator);
}

function getIntersectionsFromDiscontinuity(intersection: Intersection, nextIntersection: Intersection, playerPos: Point){
    let intersectionCandidate: Point = [...intersection.point];
    if (intersection.isBoundaryHorizontal){
        intersectionCandidate[0] = intersection.isUp ? Math.ceil(intersectionCandidate[0]) : Math.floor(intersectionCandidate[0]);
    }
    else{
        intersectionCandidate[1] = intersection.isLeft ? Math.ceil(intersectionCandidate[1]) : Math.floor(intersectionCandidate[1]);
    }

    let nextIntersectionCandidate: Point = [...nextIntersection.point];
    if (nextIntersection.isBoundaryHorizontal){
        nextIntersectionCandidate[0] = nextIntersection.isUp ? Math.floor(nextIntersectionCandidate[0]) : Math.ceil(nextIntersectionCandidate[0]);
    }
    else{
        nextIntersectionCandidate[1] = nextIntersection.isLeft ? Math.floor(nextIntersectionCandidate[1]) : Math.ceil(nextIntersectionCandidate[1]);
    }

    let candidateSquaredDistance = playerPos.map((coord, i) => coord - intersectionCandidate[i]).reduce(
        (prev, curr) => prev + curr * curr,
        0.0
    );
    let nextCandidateSquaredDistance = playerPos.map((coord, i) => coord - nextIntersectionCandidate[i]).reduce(
        (prev, curr) => prev + curr * curr,
        0.0
    );

    let closerPoint: Point;
    let closerIntersection: Intersection;
    let furtherIntersection: Intersection;
    if (candidateSquaredDistance < nextCandidateSquaredDistance){
        closerPoint = intersectionCandidate;
        closerIntersection = intersection;
        furtherIntersection = nextIntersection;
    }
    else{
        closerPoint = nextIntersectionCandidate;
        closerIntersection = nextIntersection;
        furtherIntersection = intersection;
    }

    let closerVector = playerPos.map((coord, i) => closerPoint[i] - coord);
    let furtherPoint: Point;
    if (furtherIntersection.isBoundaryHorizontal){
        let furtherVectorY = furtherIntersection.point[1] - playerPos[1];
        let furtherVectorX = closerVector[0] * furtherVectorY / closerVector[1];
        furtherPoint = [playerPos[0] + furtherVectorX, furtherIntersection.boundaryCoordinate];
    }
    else{
        let furtherVectorX = furtherIntersection.point[0] - playerPos[0];
        let furtherVectorY = closerVector[1] * furtherVectorX / closerVector[0];
        furtherPoint = [furtherIntersection.boundaryCoordinate, playerPos[1] + furtherVectorY];
    }

    let intersectionEnd = structuredClone(intersection);
    let nextIntersectionStart = structuredClone(nextIntersection);
    if (candidateSquaredDistance < nextCandidateSquaredDistance){
        intersectionEnd.point = closerPoint;
        nextIntersectionStart.point = furtherPoint;
    }
    else{
        intersectionEnd.point = furtherPoint;
        nextIntersectionStart.point = closerPoint;
    }
    intersectionEnd.otherCoordinate = intersection.isBoundaryHorizontal ? intersectionEnd.point[0] : intersectionEnd.point[1];
    nextIntersectionStart.otherCoordinate = nextIntersection.isBoundaryHorizontal ? nextIntersectionStart.point[0] : nextIntersectionStart.point[1];

    let returnVal = {
        intersectionEnd: intersectionEnd,
        nextIntersectionStart: nextIntersectionStart
    };

    if (shouldDebug){
        console.log("returnVal", returnVal);
        shouldDebug = false;
    }
    
    return returnVal;
}

function drawVerticalStripsFromIntersections(gl: WebGLRenderingContext, program: WebGLProgram, intersections: Intersection[], wallTexture: Texture){
    /*
        Format of pipeline (for now)
        [x, y, u, v, isBoundaryHorizontal]
    */
    
    let sin = Math.sin(player.angleRadians);
    let cos = Math.cos(player.angleRadians);
    let stripMiddleY = 0.5 * gl.getParameter(gl.VIEWPORT)[3];

    type IntersectionInfo = {
        prevIntersection: Intersection,
        nextIntersection: Intersection,
        stripWidthRatio: number
    };

    let intersectionsInfo: IntersectionInfo[] = [];
    for (let i = 0; i + 1 < intersections.length; ++i){
        let intersection = intersections[i];
        let nextIntersection = intersections[i + 1];

        if (intersection.isBoundaryHorizontal === nextIntersection.isBoundaryHorizontal && intersection.boundaryCoordinate === nextIntersection.boundaryCoordinate){
            intersectionsInfo.push({
                prevIntersection: intersection,
                nextIntersection: nextIntersection,
                stripWidthRatio: 1.0
            });
        }
        else{
            let newIntersectionInfo = getIntersectionsFromDiscontinuity(intersection, nextIntersection, [player.x, player.y]);
            let angleBetween = getAngleBetween(intersection.point, newIntersectionInfo.intersectionEnd.point, [player.x, player.y]);
            let widthRatio = angleBetween / ONE_DEG_TO_RAD;

            intersectionsInfo = intersectionsInfo.concat([
                {
                    prevIntersection: intersection,
                    nextIntersection: newIntersectionInfo.intersectionEnd,
                    stripWidthRatio: widthRatio
                },
                {
                    prevIntersection: newIntersectionInfo.nextIntersectionStart,
                    nextIntersection: nextIntersection,
                    stripWidthRatio: 1.0 - widthRatio
                }
            ]);
        }
    }

    let defaultStripWidth = gl.getParameter(gl.VIEWPORT)[2] / (intersections.length - 1);
    let leftX = 0.0;
    let stripData = [];
    for (const {prevIntersection, nextIntersection, stripWidthRatio} of intersectionsInfo){
        let normalizedDistance = Math.sqrt((prevIntersection.point[0] - player.x) * cos + (prevIntersection.point[1] - player.y) * sin);
        let halfHeight = 0.5 * gl.getParameter(gl.VIEWPORT)[3] / normalizedDistance;

        let scaledStripWidth = defaultStripWidth * stripWidthRatio;
        let rightX = leftX + scaledStripWidth;
        let bottomY = stripMiddleY - halfHeight;
        let topY = stripMiddleY + halfHeight;
        
        let bottomLeft = [[leftX, bottomY]];
        let bottomRight = [[rightX, bottomY]];
        let topRight = [[rightX, topY]];
        let topLeft = [[leftX, topY]];
        let coordinateInfos = [
            bottomLeft,
            bottomRight,
            topRight,
            topLeft
        ];

        let textureCoordinates = getTextureCoordinates(prevIntersection, nextIntersection);
        for (let i = 0; i < coordinateInfos.length; ++i){
            coordinateInfos[i].push(textureCoordinates[i]);
        }

        let boundaryFloat = prevIntersection.isBoundaryHorizontal ? 1.0 : 0.0;
        for (let i = 0; i < coordinateInfos.length; ++i){
            coordinateInfos[i].push([boundaryFloat]);
        }

        stripData.push([
            bottomLeft,
            bottomRight,
            topLeft,
            bottomRight,
            topRight,
            topLeft
        ]);

        leftX = rightX;
    }
    stripData = stripData.flat(Infinity) as number[];

    const DATA_BUFFER = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, DATA_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(stripData), gl.STATIC_DRAW);

    const aPosition = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 5 * Float32Array.BYTES_PER_ELEMENT, 0);

    const aTextureCoordsLocation = gl.getAttribLocation(PROGRAM, "aTextureCoordinates");
    gl.enableVertexAttribArray(aTextureCoordsLocation);
    gl.vertexAttribPointer(aTextureCoordsLocation, 2, gl.FLOAT, false, 5 * Float32Array.BYTES_PER_ELEMENT, 2 * Float32Array.BYTES_PER_ELEMENT);

    const aOrientation = gl.getAttribLocation(program, "aOrientation");
    gl.enableVertexAttribArray(aOrientation);
    gl.vertexAttribPointer(aOrientation, 1, gl.FLOAT, false, 5 * Float32Array.BYTES_PER_ELEMENT, 4 * Float32Array.BYTES_PER_ELEMENT);

    // let colors = new Array(stripData.length).fill([1.0, 0.0, 0.0]).flat();
    // const COLOR_BUFFER = gl.createBuffer();
    // gl.bindBuffer(gl.ARRAY_BUFFER, COLOR_BUFFER);
    // gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW);

    // const aColor = gl.getAttribLocation(program, "aColor");
    // gl.enableVertexAttribArray(aColor);
    // gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 3 * Float32Array.BYTES_PER_ELEMENT, 0);

    let texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, wallTexture.width, wallTexture.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, wallTexture.pixels);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const textureLocation = gl.getUniformLocation(PROGRAM, "uTexture");
    gl.uniform1i(textureLocation, 0);

    gl.drawArrays(gl.TRIANGLES, 0, stripData.length / 5);
}

const VERTEX_SRC = loadShaderSource("./shader/vertex.vs");
const FRAGMENT_SRC = loadShaderSource("./shader/fragment.fs");
let wallTexture = getDefaultWallTexture();
loadWallTexture("./texture/directional-test.png");

// Make sure canvas is fixed in size since that can ruin things later...
const WEBGL_CANVAS = document.getElementById("webgl-canvas");
if (!(WEBGL_CANVAS instanceof HTMLCanvasElement)){
    throw new TypeError("WEBGL_CANVAS not type HTMLCanvasElement");
}
const DIMENSION = 0.75 * Math.min(innerWidth, innerHeight);
WEBGL_CANVAS.width = DIMENSION;
WEBGL_CANVAS.height = DIMENSION;

const gl = WEBGL_CANVAS.getContext("webgl");
if (gl === null){
    throw new Error("WebGL not available on this device");
}

const PROGRAM = getFullShaderProgram(gl, await VERTEX_SRC, await FRAGMENT_SRC);
gl.useProgram(PROGRAM);

gl.viewport(0, 0, WEBGL_CANVAS.width, WEBGL_CANVAS.height);  // clip space -> pixels
gl.clearColor(0.5, 0.5, 0.5, 1.0);
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

let tileMap = new TileMap(gl.getParameter(gl.VIEWPORT) as Int32Array);
let player = new Player(2.85, 1.04, 1.50, tileMap);

let keyPressed = {
    up: false,
    down: false,
    left: false,
    right: false,
    printInfo: false
};

let lastFrameTime: null | number = null;
function drawScene(gl: WebGLRenderingContext, currentTexture: Texture, timestamp: number){
    const timeElapsedSeconds = lastFrameTime === null ? 0.0 : (timestamp - lastFrameTime) / 1000.0;
    lastFrameTime = timestamp;

    switch (true){
        case keyPressed.up:
            player.tryMoveForward(timeElapsedSeconds);
            break;
        case keyPressed.down:
            player.tryMoveBackward(timeElapsedSeconds);
            break;
        case keyPressed.left:
            player.turnLeft(timeElapsedSeconds);
            break;
        case keyPressed.right:
            player.turnRight(timeElapsedSeconds);
            break;
        case keyPressed.printInfo:
            console.log(player);
            keyPressed.printInfo = false;
    }
    
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

    const WINDOW_HEIGHT_HANDLE = gl.getUniformLocation(PROGRAM, "uWindowHeight");
    gl.uniform1i(WINDOW_HEIGHT_HANDLE, gl.getParameter(gl.VIEWPORT)[3] as number);

    let intersections = player.getAllIntersections(60.0);
    drawVerticalStripsFromIntersections(gl, PROGRAM, intersections, currentTexture);

    requestAnimationFrame((timestamp) => drawScene(gl, wallTexture, timestamp));
}

document.addEventListener("keydown", (event) => {
    switch (event.key){
        case "ArrowUp":
            keyPressed.up = true;
            break;
        case "ArrowDown":
            keyPressed.down = true;
            break;
        case "ArrowLeft":
            keyPressed.left = true;
            break;
        case "ArrowRight":
            keyPressed.right = true;
            break;
        case "p":
            keyPressed.printInfo = true;
            break;
    }
});

document.addEventListener("keyup", (event) => {
    switch (event.key){
        case "ArrowUp":
            keyPressed.up = false;
            break;
        case "ArrowDown":
            keyPressed.down = false;
            break;
        case "ArrowLeft":
            keyPressed.left = false;
            break;
        case "ArrowRight":
            keyPressed.right = false;
            break;
        case "p":
            keyPressed.printInfo = false;
            break;
    }
})

WEBGL_CANVAS.addEventListener("focusout", () => {
    for (let key in keyPressed){
        Object.assign(key, false);
    }
})

requestAnimationFrame((timestamp) => drawScene(gl, wallTexture, timestamp));