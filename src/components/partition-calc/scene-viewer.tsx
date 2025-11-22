
'use client';
import { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Panel, FramingProfileSide } from './types';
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

const fontLoader = new FontLoader();
let helvetikerFont: any = null;
fontLoader.load('https://cdn.jsdelivr.net/npm/three/examples/fonts/helvetiker_regular.typeface.json', (font) => {
  helvetikerFont = font;
});

const SceneViewer = ({
  panels,
  selectedPanelId,
  onPanelSelect,
}: SceneViewerProps) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const meshesRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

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
      1000
    );
    camera.position.set(5, 4, 8);
    camera.lookAt(0, 1, 0);

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(currentMount.clientWidth, currentMount.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    currentMount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.target.set(0, 1, 0);
    controls.update();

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
    const groundGeometry = new THREE.PlaneGeometry(20, 20);
    const groundMaterial = new THREE.ShadowMaterial({ opacity: 0.2 });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    
    // Grid
    const gridHelper = new THREE.GridHelper(20, 20, 0xcccccc, 0xdddddd);
    scene.add(gridHelper);

    // Animation loop
    const animate = () => {
      requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Resize handler
    const handleResize = () => {
      if (!mountRef.current) return;
      camera.aspect =
        mountRef.current.clientWidth / mountRef.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(
        mountRef.current.clientWidth,
        mountRef.current.clientHeight
      );
    };
    window.addEventListener('resize', handleResize);

    // Raycasting for selection
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onClick = (event: MouseEvent) => {
        if (!mountRef.current) return;
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(scene.children, true);
    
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
    renderer.domElement.addEventListener('click', onClick);

    return () => {
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('click', onClick);
      if (currentMount) {
        currentMount.removeChild(renderer.domElement);
      }
      renderer.dispose();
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
    const dimensionLineMaterial = new LineMaterial({ color: 0x000000, linewidth: 1 / (window.devicePixelRatio * 100) });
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
        }
        
        // --- Framing Profiles ---
        let framesGroup = panelGroup.getObjectByName('framesGroup') as THREE.Group;
        if (!framesGroup) {
            framesGroup = new THREE.Group();
            framesGroup.name = 'framesGroup';
            panelGroup.add(framesGroup);
        }

        const profileThickness = 0.025; // 2.5cm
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
                    frameMesh.position.set(0, (panel.height / 2) * (side === 'top' ? 1 : -1), PANEL_THICKNESS / 2);
                } else { // left, right
                    frameMesh.scale.set(profileThickness, length, profileThickness);
                    frameMesh.position.set((panel.width / 2) * (side === 'right' ? 1 : -1), 0, PANEL_THICKNESS / 2);
                }
            } else if (frameMesh) {
                framesGroup.remove(frameMesh);
                frameMesh.geometry.dispose();
                (frameMesh.material as THREE.Material).dispose();
            }
        });

        // --- Dimensions ---
        let dimensionsGroup = panelGroup.getObjectByName('dimensionsGroup') as THREE.Group;
        if (dimensionsGroup) {
          dimensionsGroup.children.forEach(c => {
            if(c instanceof Line2) {
              c.geometry.dispose();
            } else if(c instanceof THREE.Mesh) {
              c.geometry.dispose();
            }
          });
          panelGroup.remove(dimensionsGroup);
        }
        dimensionsGroup = new THREE.Group();
        dimensionsGroup.name = 'dimensionsGroup';
        panelGroup.add(dimensionsGroup);

        if (helvetikerFont) {
            // Width dimension
            const widthLineGeom = new LineGeometry();
            widthLineGeom.setPositions([
                -panel.width / 2, -panel.height / 2 - 0.1, 0,
                panel.width / 2, -panel.height / 2 - 0.1, 0
            ]);
            const widthLine = new Line2(widthLineGeom, dimensionLineMaterial);
            dimensionsGroup.add(widthLine);

            const widthTextGeom = new TextGeometry(`${panel.width.toFixed(2)}m`, { font: helvetikerFont, size: 0.1, height: 0.01 });
            widthTextGeom.center();
            const widthText = new THREE.Mesh(widthTextGeom, dimensionTextMaterial);
            widthText.position.set(0, -panel.height / 2 - 0.15, 0);
            dimensionsGroup.add(widthText);
            
            // Height dimension
            const heightLineGeom = new LineGeometry();
            heightLineGeom.setPositions([
                -panel.width / 2 - 0.1, -panel.height / 2, 0,
                -panel.width / 2 - 0.1, panel.height / 2, 0
            ]);
            const heightLine = new Line2(heightLineGeom, dimensionLineMaterial);
            dimensionsGroup.add(heightLine);

            const heightTextGeom = new TextGeometry(`${panel.height.toFixed(2)}m`, { font: helvetikerFont, size: 0.1, height: 0.01 });
            heightTextGeom.center();
            const heightText = new THREE.Mesh(heightTextGeom, dimensionTextMaterial);
            heightText.position.set(-panel.width / 2 - 0.15, 0, 0);
            heightText.rotation.z = Math.PI / 2;
            dimensionsGroup.add(heightText);
        }
    });

    if(rendererRef.current && sceneRef.current && rendererRef.current.domElement.parentElement){
      dimensionLineMaterial.resolution.set(rendererRef.current.domElement.parentElement.clientWidth, rendererRef.current.domElement.parentElement.clientHeight);
    }


  }, [panels, selectedPanelId]);

  return <div ref={mountRef} className="w-full h-full" />;
};

export default SceneViewer;

    