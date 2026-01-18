// AI Design Generator Plugin - Creates Figma designs from text prompts using Gemini AI

// This file holds the main code for plugins. Code in this file has access to
// the *figma document* via the figma global object.

// Global variable to store last analysis result for polling fallback
let lastAnalysisResult: any = null;

// Show the HTML UI
figma.showUI(__html__, { width: 500, height: 600 });

// Handle messages from the UI
figma.ui.onmessage = async (msg: { type: string; prompt?: string; designs?: any[]; action?: string }) => {
  console.log('Plugin: Received message:', msg);
  
  if (msg.type === 'test-communication') {
    console.log('Plugin: Received test communication message');
    console.log('Plugin: Figma plugin context is working');
    console.log('Plugin: Attempting to send response...');
    
    try {
      figma.ui.postMessage({ type: 'test-response', message: 'Plugin communication working!' });
      console.log('Plugin: Test response sent successfully');
    } catch (error) {
      console.error('Plugin: Error sending test response:', error);
    }
    return;
  }
  
  if (msg.type === 'generate-design') {
    // Send the prompt to UI for AI processing
    figma.ui.postMessage({ type: 'process-prompt', prompt: msg.prompt });
  }
  
  if (msg.type === 'check-analysis-status') {
    console.log('Plugin: Received status check, resending last analysis result');
    if (lastAnalysisResult) {
      figma.ui.postMessage(lastAnalysisResult);
      console.log('Plugin: Resent cached analysis result');
    } else {
      figma.ui.postMessage({ type: 'analysis-not-ready' });
    }
  }
  
  if (msg.type === 'analyze-selection') {
    try {
      console.log('Starting analysis...');
      const selection = figma.currentPage.selection;
      console.log('Selection length:', selection.length);
      
      if (selection.length === 0) {
        console.log('No selection, sending no-selection message');
        figma.ui.postMessage({ type: 'no-selection' });
        return;
      }
      
      // Simple, fast analysis - no complex operations
      const designAnalysis: any = {
        elements: [] as any[],
        structure: {
          totalElements: selection.length,
          hasFrames: false,
          hasText: false,
          hasShapes: false,
          maxDepth: 1
        },
        summary: `Selected ${selection.length} element${selection.length > 1 ? 's' : ''}`
      };
      
      // Quick element info gathering
      for (let i = 0; i < Math.min(selection.length, 10); i++) { // Limit to 10 elements max
        const node = selection[i];
        const elementInfo = {
          id: node.id,
          name: node.name,
          type: node.type.toLowerCase(),
          x: Math.round(node.x),
          y: Math.round(node.y),
          width: 'width' in node ? Math.round((node as any).width) : 0,
          height: 'height' in node ? Math.round((node as any).height) : 0
        };
        
        designAnalysis.elements.push(elementInfo);
        
        // Update structure flags
        if (node.type === 'FRAME') designAnalysis.structure.hasFrames = true;
        if (node.type === 'TEXT') designAnalysis.structure.hasText = true;
        if (node.type === 'RECTANGLE' || node.type === 'ELLIPSE') designAnalysis.structure.hasShapes = true;
      }
      
      console.log('Analysis complete, sending result');
      console.log('Sending message:', { 
        type: 'design-analyzed', 
        analysis: designAnalysis,
        selectionCount: selection.length
      });
      
      // Try multiple ways to send the message to ensure it gets through
      const resultMessage = { 
        type: 'design-analyzed', 
        analysis: designAnalysis,
        selectionCount: selection.length
      };
      
      // Cache the result for polling fallback
      lastAnalysisResult = resultMessage;
      
      try {
        figma.ui.postMessage(resultMessage);
        console.log('Message sent via figma.ui.postMessage');
      } catch (error) {
        console.error('Error sending message:', error);
      }
      
      // Also try a delayed send in case there's a timing issue
      setTimeout(() => {
        try {
          figma.ui.postMessage(resultMessage);
          console.log('Delayed message sent');
        } catch (error) {
          console.error('Error sending delayed message:', error);
        }
      }, 100);
      
    } catch (error: any) {
      console.error('Analysis error:', error);
      figma.ui.postMessage({ type: 'error', message: 'Failed to analyze selection: ' + error.message });
    }
  }
  
  if (msg.type === 'create-design') {
    try {
      const designs = msg.designs || [];
      const nodes: SceneNode[] = [];
      
      for (const design of designs) {
        const node = await createDesignElement(design);
        if (node) {
          figma.currentPage.appendChild(node);
          nodes.push(node);
        }
      }
      
      if (nodes.length > 0) {
        figma.currentPage.selection = nodes;
        figma.viewport.scrollAndZoomIntoView(nodes);
        figma.ui.postMessage({ type: 'design-created', count: nodes.length });
      }
    } catch (error) {
      figma.ui.postMessage({ type: 'error', message: 'Failed to create design elements' });
    }
  }
  
  if (msg.type === 'modify-selection') {
    try {
      const selection = figma.currentPage.selection;
      const modifications = msg.designs || [];
      
      await applyModificationsToSelection(selection, modifications);
      figma.ui.postMessage({ type: 'design-modified', count: selection.length });
    } catch (error) {
      figma.ui.postMessage({ type: 'error', message: 'Failed to modify selection' });
    }
  }
  
  if (msg.type === 'cancel') {
    figma.closePlugin();
  }
};

// Function to create design elements based on AI response
async function createDesignElement(design: any): Promise<SceneNode | null> {
  try {
    switch (design.type) {
      case 'rectangle':
        return createRectangle(design);
      case 'text':
        return createText(design);
      case 'circle':
        return createCircle(design);
      case 'frame':
        return createFrame(design);
      default:
        return createRectangle(design); // fallback
    }
  } catch (error) {
    console.error('Error creating design element:', error);
    return null;
  }
}

function createRectangle(design: any): RectangleNode {
  const rect = figma.createRectangle();
  rect.x = design.x || 0;
  rect.y = design.y || 0;
  rect.resize(design.width || 100, design.height || 100);
  
  // Apply background color
  if (design.color) {
    rect.fills = [{ type: 'SOLID', color: design.color }];
  }
  
  // Apply border radius (rounded corners)
  if (design.borderRadius) {
    rect.cornerRadius = design.borderRadius;
  }
  
  // Apply border/stroke
  if (design.border) {
    rect.strokes = [{ 
      type: 'SOLID', 
      color: design.border.color || { r: 0.8, g: 0.8, b: 0.8 }
    }];
    rect.strokeWeight = design.border.width || 1;
  }
  
  // Apply shadow
  if (design.shadow) {
    rect.effects = [{
      type: 'DROP_SHADOW',
      color: design.shadow.color || { r: 0, g: 0, b: 0, a: 0.1 },
      offset: { x: design.shadow.x || 0, y: design.shadow.y || 4 },
      radius: design.shadow.blur || 8,
      blendMode: 'NORMAL',
      visible: true
    }];
  }
  
  // Apply opacity
  if (design.opacity !== undefined) {
    rect.opacity = design.opacity;
  }
  
  if (design.name) {
    rect.name = design.name;
  }
  
  return rect;
}

async function createText(design: any): Promise<TextNode> {
  const text = figma.createText();
  text.x = design.x || 0;
  text.y = design.y || 0;
  
  // Load font with proper family and style
  const fontFamily = design.fontFamily || "Inter";
  const fontStyle = design.fontWeight === 'bold' ? "Bold" : 
                   design.fontWeight === 'semibold' ? "SemiBold" :
                   design.fontWeight === 'medium' ? "Medium" : "Regular";
  
  try {
    await figma.loadFontAsync({ family: fontFamily, style: fontStyle });
  } catch (error) {
    // Fallback to Inter Regular if font loading fails
    await figma.loadFontAsync({ family: "Inter", style: "Regular" });
  }
  
  text.characters = design.text || "Sample Text";
  
  // Apply font size
  if (design.fontSize) {
    text.fontSize = design.fontSize;
  }
  
  // Apply text color
  if (design.color) {
    text.fills = [{ type: 'SOLID', color: design.color }];
  }
  
  // Apply text alignment
  if (design.textAlign) {
    text.textAlignHorizontal = design.textAlign === 'center' ? 'CENTER' :
                              design.textAlign === 'right' ? 'RIGHT' : 'LEFT';
  }
  
  // Apply line height
  if (design.lineHeight) {
    text.lineHeight = { value: design.lineHeight, unit: 'PIXELS' };
  }
  
  // Apply letter spacing
  if (design.letterSpacing) {
    text.letterSpacing = { value: design.letterSpacing, unit: 'PIXELS' };
  }
  
  if (design.name) {
    text.name = design.name;
  }
  
  return text;
}

function createCircle(design: any): EllipseNode {
  const circle = figma.createEllipse();
  circle.x = design.x || 0;
  circle.y = design.y || 0;
  const size = design.size || design.width || 100;
  circle.resize(size, design.height || size);
  
  // Apply background color
  if (design.color) {
    circle.fills = [{ type: 'SOLID', color: design.color }];
  }
  
  // Apply border/stroke
  if (design.border) {
    circle.strokes = [{ 
      type: 'SOLID', 
      color: design.border.color || { r: 0.8, g: 0.8, b: 0.8 }
    }];
    circle.strokeWeight = design.border.width || 1;
  }
  
  // Apply shadow
  if (design.shadow) {
    circle.effects = [{
      type: 'DROP_SHADOW',
      color: design.shadow.color || { r: 0, g: 0, b: 0, a: 0.1 },
      offset: { x: design.shadow.x || 0, y: design.shadow.y || 4 },
      radius: design.shadow.blur || 8,
      blendMode: 'NORMAL',
      visible: true
    }];
  }
  
  // Apply opacity
  if (design.opacity !== undefined) {
    circle.opacity = design.opacity;
  }
  
  if (design.name) {
    circle.name = design.name;
  }
  
  return circle;
}

function createFrame(design: any): FrameNode {
  const frame = figma.createFrame();
  frame.x = design.x || 0;
  frame.y = design.y || 0;
  frame.resize(design.width || 200, design.height || 200);
  
  // Apply background color
  if (design.color) {
    frame.fills = [{ type: 'SOLID', color: design.color }];
  }
  
  // Apply border radius (rounded corners)
  if (design.borderRadius) {
    frame.cornerRadius = design.borderRadius;
  }
  
  // Apply border/stroke
  if (design.border) {
    frame.strokes = [{ 
      type: 'SOLID', 
      color: design.border.color || { r: 0.8, g: 0.8, b: 0.8 }
    }];
    frame.strokeWeight = design.border.width || 1;
  }
  
  // Apply shadow
  if (design.shadow) {
    frame.effects = [{
      type: 'DROP_SHADOW',
      color: design.shadow.color || { r: 0, g: 0, b: 0, a: 0.1 },
      offset: { x: design.shadow.x || 0, y: design.shadow.y || 4 },
      radius: design.shadow.blur || 8,
      blendMode: 'NORMAL',
      visible: true
    }];
  }
  
  // Apply padding (using auto layout if specified)
  if (design.padding) {
    frame.layoutMode = 'VERTICAL';
    frame.paddingTop = design.padding;
    frame.paddingBottom = design.padding;
    frame.paddingLeft = design.padding;
    frame.paddingRight = design.padding;
  }
  
  // Apply opacity
  if (design.opacity !== undefined) {
    frame.opacity = design.opacity;
  }
  
  if (design.name) {
    frame.name = design.name;
  }
  
  return frame;
}

// New function to analyze selected design elements
async function analyzeSelectedDesign(selection: readonly SceneNode[]): Promise<any> {
  const analysis: any = {
    elements: [],
    structure: {},
    summary: ""
  };
  
  // Simplified analysis - just get basic info quickly
  for (let i = 0; i < selection.length; i++) {
    const elementData = getBasicNodeInfo(selection[i]);
    analysis.elements.push(elementData);
  }
  
  // Create a simple summary
  analysis.summary = generateSimpleSummary(analysis.elements);
  analysis.structure = {
    totalElements: analysis.elements.length,
    hasFrames: analysis.elements.some((el: any) => el.type === 'frame'),
    hasText: analysis.elements.some((el: any) => el.type === 'text'),
    hasShapes: analysis.elements.some((el: any) => el.type === 'rectangle' || el.type === 'ellipse'),
    maxDepth: 1 // Simplified
  };
  
  return analysis;
}

function getBasicNodeInfo(node: SceneNode): any {
  const baseData: any = {
    id: node.id,
    name: node.name,
    type: node.type.toLowerCase(),
    x: Math.round(node.x),
    y: Math.round(node.y),
    width: 'width' in node ? Math.round(node.width) : 0,
    height: 'height' in node ? Math.round(node.height) : 0
  };
  
  // Get color if available
  if (node.type === 'RECTANGLE' || node.type === 'ELLIPSE' || node.type === 'FRAME') {
    const fills = 'fills' in node ? (node as any).fills : [];
    if (fills && Array.isArray(fills) && fills.length > 0 && fills[0].type === 'SOLID') {
      const color = fills[0].color;
      baseData.color = {
        r: Math.round(color.r * 255),
        g: Math.round(color.g * 255), 
        b: Math.round(color.b * 255)
      };
    }
  }
  
  // Get text content
  if (node.type === 'TEXT') {
    const textNode = node as TextNode;
    baseData.text = textNode.characters;
    baseData.fontSize = textNode.fontSize;
  }
  
  return baseData;
}

function generateSimpleSummary(elements: any[]): string {
  const counts: { [key: string]: number } = {};
  elements.forEach((el: any) => {
    counts[el.type] = (counts[el.type] || 0) + 1;
  });
  
  const parts = Object.keys(counts).map((type: string) => {
    const count = counts[type];
    return `${count} ${type}${count > 1 ? 's' : ''}`;
  });
  return `Design with ${parts.join(', ')}`;
}

// New function to apply AI modifications to existing selection
async function applyModificationsToSelection(selection: readonly SceneNode[], modifications: any[]) {
  for (let i = 0; i < Math.min(selection.length, modifications.length); i++) {
    const node = selection[i];
    const mod = modifications[i];
    
    await applyModificationToNode(node, mod);
  }
}

async function applyModificationToNode(node: SceneNode, modification: any) {
  try {
    // Apply position changes
    if (modification.x !== undefined) node.x = modification.x;
    if (modification.y !== undefined) node.y = modification.y;
    
    // Apply size changes
    if (modification.width !== undefined && modification.height !== undefined) {
      if ('resize' in node) {
        node.resize(modification.width, modification.height);
      }
    }
    
    // Apply color changes
    if (modification.color && 'fills' in node) {
      node.fills = [{ type: 'SOLID', color: modification.color }];
    }
    
    // Apply text changes
    if (modification.text && node.type === 'TEXT') {
      const textNode = node as TextNode;
      await figma.loadFontAsync({ family: "Inter", style: "Regular" });
      textNode.characters = modification.text;
      
      if (modification.fontSize) {
        textNode.fontSize = modification.fontSize;
      }
    }
    
    // Apply name changes
    if (modification.name) {
      node.name = modification.name;
    }
    
  } catch (error) {
    console.error('Error applying modification:', error);
  }
}
