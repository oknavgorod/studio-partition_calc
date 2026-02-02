'use client';
import { useRef, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Panel, FramingProfileSide, VerticalProfileExtension, HorizontalProfileExtension } from './types';
import { PANEL_THICKNESS } from '@/lib/constants';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';

interface SceneViewerProps {
  panels: Panel[];
  selectedPanelId: string | null;
  onPanelSelect: (id: string | null) => void;
}

export interface SceneViewerHandle {
  exportToPng: () => void;
}

const fontLoader = new FontLoader();
let helvetikerFont: any = null;
fontLoader.load('https://cdn.jsdelivr.net/npm/three/examples/fonts/helvetiker_regular.typeface.json', (font) => {
  helvetikerFont = font;
});

const SceneViewer = forwardRef<SceneViewerHandle, SceneViewerProps>(({
  panels,
  selectedPanelId,
  onPanelSelect,
}, ref) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const meshesRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const lastCameraPosition = useRef<THREE.Vector3>(new THREE.Vector3(5000, 4000, 8000));
  const lastTargetPosition = useRef<THREE.Vector3>(new THREE.Vector3(0, 1000, 0));

  useImperativeHandle(ref, () => ({
    exportToPng: () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      
      if (renderer && scene && camera && controls) {
        const grid = scene.getObjectByName('grid');
        const ground = scene.getObjectByName('ground');
        
        // Store original states
        const originalBackground = scene.background;
        const gridVisible = grid ? grid.visible : false;
        const groundVisible = ground ? ground.visible : false;
        const originalCameraPosition = camera.position.clone();
        const originalControlsTarget = controls.target.clone();


        // Prepare for export
        scene.background = null;
        if (grid) grid.visible = false;
        if (ground) ground.visible = false;

        // Add dimensions for export
        const exportDimensionGroups: { parent: THREE.Object3D, group: THREE.Group }[] = [];
        if (helvetikerFont) {
            panels.forEach(panel => {
                const panelGroup = meshesRef.current.get(panel.id);
                if (panelGroup) {
                    const mainMesh = panelGroup.getObjectByName("mainMesh") as THREE.Mesh;
                    if (mainMesh) {
                        const textSize = Math.min(panel.width, panel.height) / 18;
                        const text = `${panel.width.toFixed(0)} x ${panel.height.toFixed(0)}`;
                        
                        const textGeom = new TextGeometry(text, { font: helvetikerFont, size: textSize, height: 1 });
                        textGeom.center();
                        
                        const textMaterial = new THREE.MeshBasicMaterial({ color: 0x333333 });
                        const dimensionText = new THREE.Mesh(textGeom, textMaterial);
                        dimensionText.position.z = PANEL_THICKNESS / 2 + 2; // Slightly in front
                        
                        const exportGroup = new THREE.Group();
                        exportGroup.name = "exportDimensionsGroup";
                        exportGroup.add(dimensionText);
                        
                        mainMesh.add(exportGroup);
                        exportDimensionGroups.push({ parent: mainMesh, group: exportGroup });
                    }
                }
            });
        }


        // --- Start of new logic: Auto-framing ---
        const boundingBox = new THREE.Box3();
        let contentExists = false;
        
        panels.forEach(panel => {
          const mesh = meshesRef.current.get(panel.id);
          if (mesh) {
            boundingBox.expandByObject(mesh);
            contentExists = true;
          }
        });
        
        if (contentExists && !boundingBox.isEmpty()) {
            const center = boundingBox.getCenter(new THREE.Vector3());
            const size = boundingBox.getSize(new THREE.Vector3());

            const maxDim = Math.max(size.x, size.y, size.z);
            const fov = camera.fov * (Math.PI / 180);
            
            // Calculate distance to fit the object in view
            let cameraDistance = maxDim / (2 * Math.tan(camera.fov * Math.PI / 360));
            cameraDistance *= 1.25; // Add some padding

            // Maintain the current camera viewing angle (direction)
            const direction = new THREE.Vector3();
            direction.subVectors(camera.position, controls.target).normalize();
            
            if (direction.lengthSq() === 0) {
              // Handle case where camera is at the target
              direction.set(0, 0.5, 1);
            }

            // Set new camera position and target
            const newPosition = new THREE.Vector3();
            newPosition.copy(center).add(direction.multiplyScalar(cameraDistance));
            
            camera.position.copy(newPosition);
            controls.target.copy(center);
            controls.update(); // Make sure controls know about the change
        }
        // --- End of new logic ---
        
        // Render the scene for export
        renderer.render(scene, camera);
        
        const dataUrl = renderer.domElement.toDataURL('image/png');
        
        // Remove temporary dimensions
        exportDimensionGroups.forEach(({ parent, group }) => {
            parent.remove(group);
            group.traverse(child => {
                if (child instanceof THREE.Mesh) {
                    child.geometry.dispose();
                    if (child.material instanceof THREE.Material) {
                        child.material.dispose();
                    }
                }
            });
        });

        // Restore original state
        scene.background = originalBackground;
        if (grid) grid.visible = gridVisible;
        if (ground) ground.visible = groundVisible;
        camera.position.copy(originalCameraPosition);
        controls.target.copy(originalControlsTarget);
        controls.update();


        const link = document.createElement('a');
        link.download = 'partition-design.png';
        link.href = dataUrl;
        link.click();

        // The animation loop will re-render the scene with the original settings on the next frame.
      }
    },
  }), [panels]);
  
  useEffect(() => {
    if (!mountRef.current) return;

    const currentMount = mountRef.current;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf0faff);
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(
      50,
      currentMount.clientWidth / currentMount.clientHeight,
      0.1,
      100000
    );
    camera.position.copy(lastCameraPosition.current);
    camera.lookAt(lastTargetPosition.current);
    cameraRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    renderer.setSize(currentMount.clientWidth, currentMount.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    currentMount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.target.copy(lastTargetPosition.current);
    controls.update();
    controlsRef.current = controls;

    const saveCameraState = () => {
        if (cameraRef.current) {
            lastCameraPosition.current.copy(cameraRef.current.position);
        }
        if (controlsRef.current) {
            lastTargetPosition.current.copy(controlsRef.current.target);
        }
    }
    controls.addEventListener('end', saveCameraState);


    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
    directionalLight.position.set(5, 10, 7.5);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    scene.add(directionalLight);

    // Ground
    const groundGeometry = new THREE.PlaneGeometry(20000, 20000);
    const groundMaterial = new THREE.ShadowMaterial({ opacity: 0.2 });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.name = 'ground';
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    
    // Grid
    const gridHelper = new THREE.GridHelper(20000, 20, 0xcccccc, 0xdddddd);
    gridHelper.name = 'grid';
    scene.add(gridHelper);

    // Animation loop
    const animate = () => {
      requestAnimationFrame(animate);
      if (controlsRef.current && rendererRef.current && sceneRef.current && cameraRef.current) {
        controlsRef.current.update();
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    animate();

    // Resize handler
    const handleResize = () => {
      if (!mountRef.current || !cameraRef.current || !rendererRef.current) return;
      cameraRef.current.aspect =
        mountRef.current.clientWidth / mountRef.current.clientHeight;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(
        mountRef.current.clientWidth,
        mountRef.current.clientHeight
      );
    };
    window.addEventListener('resize', handleResize);

    // Raycasting for selection
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onClick = (event: MouseEvent) => {
        if (!mountRef.current || !rendererRef.current || !cameraRef.current || !sceneRef.current) return;
        const rect = rendererRef.current.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
        raycaster.setFromCamera(mouse, cameraRef.current);
        const intersects = raycaster.intersectObjects(sceneRef.current.children, true);
    
        let clickedPanelId: string | null = null;
        for (const intersect of intersects) {
            let obj = intersect.object;
            while(obj.parent && !obj.userData.panelId) {
                obj = obj.parent;
            }
            if (obj.userData.panelId) {
                clickedPanelId = obj.userData.panelId;
                break;
            }
        }
        onPanelSelect(clickedPanelId);
    };
    rendererRef.current.domElement.addEventListener('click', onClick);

    return () => {
      window.removeEventListener('resize', handleResize);
       if (controlsRef.current) {
          controlsRef.current.removeEventListener('end', saveCameraState);
          controlsRef.current.dispose();
      }
      if (rendererRef.current) {
        rendererRef.current.domElement.removeEventListener('click', onClick);
      }
      if (currentMount && rendererRef.current) {
        currentMount.removeChild(rendererRef.current.domElement);
      }
      if(rendererRef.current) {
        rendererRef.current.dispose();
      }
    };
  }, [onPanelSelect]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    // Materials
    const defaultMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.1 });
    const leafMaterial = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.8, metalness: 0.1 });
    const selectedMaterial = new THREE.MeshStandardMaterial({ color: 0xa7d9ed, emissive: 0x94da77, emissiveIntensity: 0.5, roughness: 0.5 });
    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.5, metalness: 0.8 });
    const hardwareMaterial = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.3, metalness: 0.9 });
    const dimensionLineMaterial = new LineMaterial({ color: 0x000000, linewidth: 1 });
    const dimensionTextMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });

    // Sync panels
    const currentPanelIds = new Set(panels.map(p => p.id));
    
    // Remove old meshes
    meshesRef.current.forEach((mesh, id) => {
        if (!currentPanelIds.has(id)) {
            scene.remove(mesh);
            meshesRef.current.delete(id);
        }
    });

    panels.forEach((panel) => {
        let panelGroup = meshesRef.current.get(panel.id) as THREE.Group;
        const isSelected = panel.id === selectedPanelId;

        if (!panelGroup) {
            panelGroup = new THREE.Group();
            panelGroup.userData.panelId = panel.id;
            meshesRef.current.set(panel.id, panelGroup);
            scene.add(panelGroup);

            const geometry = new THREE.BoxGeometry(panel.width, panel.height, PANEL_THICKNESS);
            const mainMesh = new THREE.Mesh(geometry, isSelected ? selectedMaterial : (panel.type === 'leaf' ? leafMaterial : defaultMaterial));
            mainMesh.castShadow = true;
            mainMesh.receiveShadow = true;
            mainMesh.name = "mainMesh";
            panelGroup.add(mainMesh);
        }

        panelGroup.position.set(panel.position.x, panel.position.y, panel.position.z);
        panelGroup.rotation.set(panel.rotation.x, panel.rotation.y, panel.rotation.z);

        const mainMesh = panelGroup.getObjectByName("mainMesh") as THREE.Mesh;
        if (mainMesh) {
            mainMesh.material = isSelected ? selectedMaterial : (panel.type === 'leaf' ? leafMaterial : defaultMaterial);
            
            const currentGeomParams = (mainMesh.geometry as THREE.BoxGeometry).parameters;
            if (currentGeomParams.width !== panel.width || currentGeomParams.height !== panel.height) {
                mainMesh.geometry.dispose();
                mainMesh.geometry = new THREE.BoxGeometry(panel.width, panel.height, PANEL_THICKNESS);
            }
            
            // Handle rotation pivot by shifting the mesh within the group
            let pivotOffset = 0;
            if (panel.rotationPivot === 'left') {
                pivotOffset = panel.width / 2;
            } else if (panel.rotationPivot === 'right') {
                pivotOffset = -panel.width / 2;
            }
            mainMesh.position.set(pivotOffset, 0, 0);

        }
        
        // --- Framing Profiles ---
        let framesGroup = mainMesh.getObjectByName('framesGroup') as THREE.Group;
        if (!framesGroup) {
            framesGroup = new THREE.Group();
            framesGroup.name = 'framesGroup';
            mainMesh.add(framesGroup); // Add to mainMesh to pivot with it
        }

        const profileThickness = 25; // 25mm
        const sides = Object.keys(panel.framingProfiles) as FramingProfileSide[];
        sides.forEach(side => {
            let frameMesh = framesGroup.getObjectByName(`frame_${side}`) as THREE.Mesh;
            const profile = panel.framingProfiles[side];

            if (profile.enabled) {
                if (!frameMesh) {
                    const frameGeom = new THREE.BoxGeometry(1, 1, 1);
                    frameMesh = new THREE.Mesh(frameGeom, frameMaterial);
                    frameMesh.name = `frame_${side}`;
                    framesGroup.add(frameMesh);
                }

                const length = profile.length;
                if (side === 'top' || side === 'bottom') {
                    frameMesh.scale.set(length, profileThickness, profileThickness);
                    const extension = length - panel.width;
                    let xOffset = 0;
                    const dir = profile.extensionDirection as HorizontalProfileExtension;

                    if (dir === 'left') {
                      xOffset = -extension / 2;
                    } else if (dir === 'right') {
                      xOffset = extension / 2;
                    } // 'symmetric' is 0

                    frameMesh.position.set(xOffset, (panel.height / 2) * (side === 'top' ? 1 : -1), PANEL_THICKNESS / 2);
                } else { // left, right
                    frameMesh.scale.set(profileThickness, length, profileThickness);
                    const extension = length - panel.height;
                    let yOffset = 0;
                    const dir = profile.extensionDirection as VerticalProfileExtension;
                    
                    if (dir === 'down') {
                      yOffset = -extension / 2;
                    } else if (dir === 'up') {
                      yOffset = extension / 2;
                    } // 'symmetric' is 0
                    
                    frameMesh.position.set((panel.width / 2) * (side === 'right' ? 1 : -1), yOffset, PANEL_THICKNESS / 2);
                }
            } else if (frameMesh) {
                framesGroup.remove(frameMesh);
                frameMesh.geometry.dispose();
                if (frameMesh.material instanceof THREE.Material) {
                  frameMesh.material.dispose();
                }
            }
        });

        // --- Hardware ---
        let hardwareGroup = mainMesh.getObjectByName('hardwareGroup') as THREE.Group;
        if (!hardwareGroup) {
            hardwareGroup = new THREE.Group();
            hardwareGroup.name = 'hardwareGroup';
            mainMesh.add(hardwareGroup);
        }

        // Clear existing hardware before adding new ones
        while(hardwareGroup.children.length > 0){ 
            const child = hardwareGroup.children[0];
            if(child instanceof THREE.Mesh) {
                child.geometry.dispose();
                const material = child.material;
                if(Array.isArray(material)) {
                  material.forEach(m => m.dispose());
                } else if (material instanceof THREE.Material) {
                  material.dispose();
                }
            }
            hardwareGroup.remove(child); 
        }
        
        if (panel.type === 'leaf') {
            const hingeSide = panel.openingDirection === 'right' ? 1 : -1;
            const lockSide = -hingeSide;

            if (panel.hinges && panel.hinges > 0) {
                 const numHinges = Math.max(2, panel.hinges);
                 for (let i = 0; i < numHinges; i++) {
                    const hingeGeom = new THREE.BoxGeometry(10, 100, 10);
                    const hinge = new THREE.Mesh(hingeGeom, hardwareMaterial);
                    const yPos = (panel.height / 2 - 200) - i * ((panel.height - 400) / (numHinges -1));
                    hinge.position.set(hingeSide * (panel.width / 2 - 5), yPos, PANEL_THICKNESS / 2 + 5);
                    hardwareGroup.add(hinge);
                }
            }
            if (panel.lock) {
                const lockGeom = new THREE.CylinderGeometry(30, 30, 15, 32);
                const lock = new THREE.Mesh(lockGeom, hardwareMaterial);
                lock.position.set(lockSide * (panel.width / 2 - 60), 0, PANEL_THICKNESS/2);
                lock.rotation.x = Math.PI / 2;
                hardwareGroup.add(lock);

                const handleGeom = new THREE.BoxGeometry(20, 120, 20);
                const handle = new THREE.Mesh(handleGeom, hardwareMaterial);
                handle.position.set(lockSide * (panel.width / 2 - 60), 0, PANEL_THICKNESS/2 + 20);
                hardwareGroup.add(handle);
            }
        }


        // --- Dimensions ---
        let dimensionsGroup = mainMesh.getObjectByName('dimensionsGroup') as THREE.Group;
        if (!dimensionsGroup) {
            dimensionsGroup = new THREE.Group();
            dimensionsGroup.name = 'dimensionsGroup';
            mainMesh.add(dimensionsGroup); // Add to mainMesh to pivot with it
        }

        // Clear existing dimensions before adding new ones
        while(dimensionsGroup.children.length > 0){ 
            const child = dimensionsGroup.children[0];
            if (child instanceof THREE.Mesh || child instanceof Line2) {
              if (child.geometry) child.geometry.dispose();
              const material = (child as THREE.Mesh).material;
              if (material) {
                if (Array.isArray(material)) {
                  material.forEach(m => m.dispose());
                } else {
                  material.dispose();
                }
              }
            }
            dimensionsGroup.remove(child);
        }

        if (helvetikerFont && isSelected) {
            const lineOffset = 100;
            const textOffset = 150;
            const textSize = 50;

            // Width dimension
            const widthLineGeom = new LineGeometry();
            widthLineGeom.setPositions([
                -panel.width / 2, -panel.height / 2 - lineOffset, PANEL_THICKNESS/2 + 1,
                panel.width / 2, -panel.height / 2 - lineOffset, PANEL_THICKNESS/2 + 1
            ]);
            const widthLine = new Line2(widthLineGeom, dimensionLineMaterial);
            dimensionsGroup.add(widthLine);

            const widthTextGeom = new TextGeometry(`${panel.width.toFixed(0)}`, { font: helvetikerFont, size: textSize, height: 1 });
            widthTextGeom.center();
            const widthText = new THREE.Mesh(widthTextGeom, dimensionTextMaterial);
            widthText.position.set(0, -panel.height / 2 - textOffset, PANEL_THICKNESS/2 + 1);
            dimensionsGroup.add(widthText);
            
            // Height dimension
            const heightLineGeom = new LineGeometry();
            heightLineGeom.setPositions([
                -panel.width / 2 - lineOffset, -panel.height / 2, PANEL_THICKNESS/2 + 1,
                -panel.width / 2 - lineOffset, panel.height / 2, PANEL_THICKNESS/2 + 1
            ]);
            const heightLine = new Line2(heightLineGeom, dimensionLineMaterial);
            dimensionsGroup.add(heightLine);

            const heightTextGeom = new TextGeometry(`${panel.height.toFixed(0)}`, { font: helvetikerFont, size: textSize, height: 1 });
            heightTextGeom.center();
            const heightText = new THREE.Mesh(heightTextGeom, dimensionTextMaterial);
            heightText.position.set(-panel.width / 2 - textOffset, 0, PANEL_THICKNESS/2 + 1);
            heightText.rotation.z = Math.PI / 2;
            dimensionsGroup.add(heightText);
        }
    });

    if(rendererRef.current && sceneRef.current && rendererRef.current.domElement.parentElement){
      dimensionLineMaterial.resolution.set(rendererRef.current.domElement.parentElement.clientWidth, rendererRef.current.domElement.parentElement.clientHeight);
    }

  }, [panels, selectedPanelId]);

  return <div ref={mountRef} className="w-full h-full" />;
});
SceneViewer.displayName = 'SceneViewer';

export default SceneViewer;
