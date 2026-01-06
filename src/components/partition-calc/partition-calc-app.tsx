'use client';

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarGroup,
  SidebarInset,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import SceneViewer from './scene-viewer';
import type { SceneViewerHandle } from './scene-viewer';
import type { Panel, PanelType, SidePanelPosition, FramingProfileSide, OpeningDirection, RotationPivot, SidePanelInstallation, VerticalProfileExtension, HorizontalProfileExtension, ProfileType, LegPosition } from './types';
import {
  DoorOpen,
  FileDown,
  LayoutTemplate,
  Move3d,
  PanelRight,
  RotateCw,
  Trash2,
  FileSpreadsheet,
} from 'lucide-react';
import { PANEL_THICKNESS } from '@/lib/constants';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import * as XLSX from 'xlsx';

const PANEL_GAP = 0; // 0mm gap between facade panels

export default function PartitionCalcApp() {
  const [panels, setPanels] = useState<Panel[]>([]);
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const sceneViewerRef = useRef<SceneViewerHandle>(null);

  const selectedPanel = useMemo(
    () => panels.find((p) => p.id === selectedPanelId) || null,
    [panels, selectedPanelId]
  );

  const calculateFacadePositions = useCallback((currentPanels: Panel[]): Panel[] => {
    let xOffset = 0;
    const facadePanels = currentPanels
      .filter((p) => !p.attachedTo && (p.type === 'facade' || p.type === 'leaf'))
      .sort((a, b) => (a.creationTime || 0) - (b.creationTime || 0)); // Sort by creation time to maintain order
    
    const updatedFacadePanels = facadePanels.map((panel) => {
        const newX = xOffset + panel.width / 2;
        const updatedPanel = {
          ...panel,
          position: { ...panel.position, x: newX },
        };
        xOffset += panel.width + PANEL_GAP;
        return updatedPanel;
    });
  
    const facadeMap = new Map(updatedFacadePanels.map(p => [p.id, p]));
  
    // Create a map of all panels for easy lookup
    const allPanelsMap = new Map(currentPanels.map(p => [p.id, p]));

    // First update the main facade line
    let repositioned = currentPanels.map(p => facadeMap.get(p.id) || p);
    
    // Now recursively update attached panels
    const updateAttachedPanels = (parentId: string) => {
      const parentPanel = repositioned.find(p => p.id === parentId);
      if (!parentPanel) return;

      const children = repositioned.filter(p => p.attachedTo === parentId)
        .sort((a, b) => (a.creationTime || 0) - (b.creationTime || 0));
      
      let currentOffset = (parentPanel.type === 'side' ? parentPanel.width / 2 : parentPanel.width / 2);
      
      // Separate side panels and facade/leaf panels
      const sideChildren = children.filter(c => c.type === 'side');
      const facadeChildren = children.filter(c => c.type === 'facade' || c.type === 'leaf');


      sideChildren.forEach(child => {
        const { x, z } = calculateSidePanelPosition(parentPanel, child);
        const childIndex = repositioned.findIndex(p => p.id === child.id);
        if (childIndex !== -1) {
          repositioned[childIndex] = { ...child, position: { ...child.position, x, z } };
          updateAttachedPanels(child.id);
        }
      });
      
      let parentEdgeOffset = parentPanel.type === 'facade' || parentPanel.type === 'leaf' 
          ? parentPanel.width / 2
          : parentPanel.width / 2;
      
      currentOffset = parentPanel.type === 'side' ? parentPanel.width / 2 : parentPanel.width / 2 - parentPanel.width;


      facadeChildren.forEach(child => {
         const childIndex = repositioned.findIndex(p => p.id === child.id);
         if(childIndex !== -1){
            const {x, y, z} = parentPanel.position;
            const {y: rotY} = parentPanel.rotation;

            const offsetX = currentOffset + child.width / 2 + (repositioned[childIndex - 1] && repositioned[childIndex - 1].attachedTo === parentId ? PANEL_GAP : 0);

            // Position relative to parent
            let newX, newZ;
            if (parentPanel.type === 'side') {
              const offset = parentPanel.width / 2 + child.width / 2 + PANEL_GAP;
              newX = x + Math.cos(rotY) * offset;
              newZ = z + Math.sin(rotY) * offset;
            } else {
              newX = x + Math.cos(rotY) * offsetX;
              newZ = z + Math.sin(rotY) * offsetX;
            }
            
            repositioned[childIndex] = { ...child, position: { ...child.position, x: newX, z: newZ }};
            currentOffset += child.width + PANEL_GAP;
            updateAttachedPanels(child.id);
         }
      });
    };
    
    // Start the recursive update from root panels
    repositioned.forEach(p => {
        if (!p.attachedTo) {
            updateAttachedPanels(p.id);
        }
    });

    return repositioned;
  }, []);

  const calculateSidePanelPosition = useCallback((facade: Panel, sidePanel: Panel) => {
    let x = facade.position.x;
    let z = facade.position.z;
    const { y: parentRotY } = facade.rotation;

    const position = sidePanel.attachmentPosition!;
    const sidePanelWidth = sidePanel.width;
    const installation = sidePanel.installation!;

    let parentEdgeOffset = 0;
    if (position === 'left') {
        parentEdgeOffset = -facade.width / 2;
    } else if (position === 'right') {
        parentEdgeOffset = facade.width / 2;
    } else if (position === 'center') {
        parentEdgeOffset = 0; // Center attachment
    }

    const zSign = installation === 'outside' ? 1 : -1;
    const sidePanelCenterOffset = zSign * (sidePanelWidth / 2 + PANEL_THICKNESS / 2);

    // Rotate offsets by parent rotation
    const rotatedEdgeX = Math.cos(parentRotY) * parentEdgeOffset;
    const rotatedEdgeZ = Math.sin(parentRotY) * parentEdgeOffset;

    const rotatedSidePanelOffsetX = Math.cos(parentRotY + Math.PI / 2) * sidePanelCenterOffset;
    const rotatedSidePanelOffsetZ = Math.sin(parentRotY + Math.PI / 2) * sidePanelCenterOffset;
    
    x += rotatedEdgeX + rotatedSidePanelOffsetX;
    z += rotatedEdgeZ + rotatedSidePanelOffsetZ;

    return { x, z };
  }, []);

  const repositionPanels = useCallback((panelsToUpdate: Panel[]): Panel[] => {
      let mainFacadePanels = panelsToUpdate.filter(p => !p.attachedTo);
      mainFacadePanels.sort((a,b) => (a.creationTime || 0) - (b.creationTime || 0));

      let currentX = 0;
      const positionedMainFacade: Panel[] = [];
      mainFacadePanels.forEach(panel => {
        const newX = currentX + panel.width / 2;
        positionedMainFacade.push({ ...panel, position: { ...panel.position, x: newX } });
        currentX += panel.width + PANEL_GAP;
      });

      let allPanels = [...panelsToUpdate];
      positionedMainFacade.forEach(p => {
        const index = allPanels.findIndex(ap => ap.id === p.id);
        if (index !== -1) {
          allPanels[index] = p;
        }
      });
      
      const panelMap = new Map(allPanels.map(p => [p.id, p]));

      const processedPanels = new Set<string>();

      const updateChildrenRecursively = (parentId: string) => {
        if(processedPanels.has(parentId)) return;
        processedPanels.add(parentId);
        
        const parentPanel = panelMap.get(parentId);
        if (!parentPanel) return;

        const children = allPanels.filter(p => p.attachedTo === parentId).sort((a,b) => (a.creationTime || 0) - (b.creationTime || 0));
        
        // This is the starting offset from the parent's center
        let linearOffset = -parentPanel.width / 2;
        if(parentPanel.type === 'side'){
           linearOffset = parentPanel.width / 2;
        }


        children.forEach((child, index) => {
          let newPos: {x: number, y: number, z: number};

          if (child.type === 'side') {
            const { x, z } = calculateSidePanelPosition(parentPanel, child);
            newPos = { ...child.position, x, z };
          } else {
            // Facade or leaf attached to another panel
            const parentRotY = parentPanel.rotation.y;
            
            // Find the previous sibling of the same type (facade/leaf) to position relative to it
            const facadeAndLeafSiblings = children.filter(c => c.type === 'facade' || c.type === 'leaf');
            const currentChildIndexInSiblings = facadeAndLeafSiblings.findIndex(c => c.id === child.id);
            const prevSibling = currentChildIndexInSiblings > 0 ? facadeAndLeafSiblings[currentChildIndexInSiblings-1] : null;

            if (prevSibling) {
               const prevSiblingPanel = panelMap.get(prevSibling.id);
               if (prevSiblingPanel) {
                // Find the previous sibling in the main 'children' array to correctly get its offset
                const prevChildIndex = children.findIndex(c => c.id === prevSibling.id);
                // The linear offset is cumulative
                linearOffset += prevSiblingPanel.width + PANEL_GAP;
               }
            } else {
                // It's the first facade/leaf child
                if(parentPanel.type === 'side'){
                   linearOffset = parentPanel.width / 2;
                } else {
                   linearOffset = -parentPanel.width / 2;
                }
            }
            
            const offset = linearOffset + child.width / 2;
            
            let anchorX = parentPanel.position.x;
            let anchorZ = parentPanel.position.z;

            const newX = anchorX + Math.cos(parentRotY) * offset;
            const newZ = anchorZ + Math.sin(parentRotY) * offset;
            newPos = { ...child.position, x: newX, z: newZ };
          }

          const childIndex = allPanels.findIndex(p => p.id === child.id);
          if (childIndex !== -1) {
            allPanels[childIndex] = { ...child, position: newPos };
            panelMap.set(child.id, allPanels[childIndex]);
          }
          
          updateChildrenRecursively(child.id);
        });
      };

      allPanels.forEach(p => {
        if (!p.attachedTo) {
          updateChildrenRecursively(p.id);
        }
      });

      return allPanels;
  }, [calculateSidePanelPosition]);


  const addPanel = (type: PanelType) => {
    setPanels(prevPanels => {
        let newPanels = [...prevPanels];

        const creationTime = Date.now();
        const newPanel: Partial<Panel> & { type: PanelType } = {
            id: `panel_${creationTime}`,
            type,
            width: type === 'leaf' ? 800 : 1200,
            height: 2100,
            creationTime,
            framingProfiles: {
                top: { enabled: false, length: 0, extensionDirection: 'left', profileType: 'wide-u' },
                bottom: { enabled: false, length: 0, extensionDirection: 'left', profileType: 'wide-u' },
                left: { enabled: false, length: 0, extensionDirection: 'down', profileType: 'wide-u' },
                right: { enabled: false, length: 0, extensionDirection: 'down', profileType: 'wide-u' },
            },
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            rotationPivot: 'center',
            legs: 0,
            legPosition: 'distributed',
        };

        newPanel.height = selectedPanel ? selectedPanel.height : 2100;
        newPanel.position!.y = newPanel.height / 2;

        if (type === 'leaf') {
            newPanel.hinges = 2;
            newPanel.lock = true;
            newPanel.openingDirection = 'right';
        }

        if (selectedPanel) {
            newPanel.attachedTo = selectedPanel.id;
            newPanel.height = selectedPanel.height; // Inherit height
            newPanel.position!.y = selectedPanel.position.y;
            
            if (type === 'side') {
                newPanel.attachmentPosition = 'right';
                newPanel.installation = 'outside';
                newPanel.width = 1000;
                newPanel.rotation = { ...selectedPanel.rotation, y: selectedPanel.rotation.y + Math.PI / 2 };
            } else if (type === 'facade' || type === 'leaf') {
                if (selectedPanel.type === 'side') {
                    newPanel.rotation = { ...selectedPanel.rotation };
                } else {
                    newPanel.rotation = { ...selectedPanel.rotation };
                }
            }
        } else {
            if (type === 'side') {
                alert('Please select a panel to attach the side panel to.');
                return prevPanels;
            }
             newPanel.position = { x: 0, y: newPanel.height! / 2, z: 0 };
        }

        const finalPanel = newPanel as Panel;
        finalPanel.framingProfiles.top.length = finalPanel.width;
        finalPanel.framingProfiles.bottom.length = finalPanel.width;
        finalPanel.framingProfiles.left.length = finalPanel.height;
        finalPanel.framingProfiles.right.length = finalPanel.height;

        newPanels.push(finalPanel);
        setSelectedPanelId(finalPanel.id);
        
        return repositionPanels(newPanels);
    });
  };

  const updatePanel = (id: string, updates: Partial<Panel>) => {
    setPanels(prev => {
        let panelUpdated = false;
        let needsReposition = false;
        let newPanels = [...prev];

        if (updates.height !== undefined) {
            const newHeight = updates.height;
            const panelMap = new Map(newPanels.map(p => [p.id, p]));
            
            // Find the root of the chain
            let rootId = id;
            let current = panelMap.get(id);
            while(current && current.attachedTo) {
                rootId = current.attachedTo;
                current = panelMap.get(rootId);
            }

            // Propagate height change down from the root
            const updateChainHeight = (panelId: string, height: number) => {
                const panelIndex = newPanels.findIndex(p => p.id === panelId);
                if (panelIndex !== -1) {
                    const oldPanel = newPanels[panelIndex];
                    if (oldPanel.height !== height) {
                        newPanels[panelIndex] = { 
                            ...oldPanel, 
                            height: height, 
                            position: { ...oldPanel.position, y: height / 2 },
                            framingProfiles: {
                                ...oldPanel.framingProfiles,
                                left: { ...oldPanel.framingProfiles.left, length: height },
                                right: { ...oldPanel.framingProfiles.right, length: height },
                            }
                        };
                        const children = newPanels.filter(p => p.attachedTo === panelId);
                        children.forEach(child => updateChainHeight(child.id, height));
                    }
                }
            };
            updateChainHeight(rootId, newHeight);
            panelUpdated = true;
        }

        const panelIndex = newPanels.findIndex(p => p.id === id);
        if (panelIndex !== -1) {
            const updatedPanel = { ...newPanels[panelIndex], ...updates };
            newPanels[panelIndex] = updatedPanel;

            if (updates.width !== undefined || updates.attachmentPosition !== undefined || updates.installation !== undefined || updates.rotation?.y !== undefined) {
                needsReposition = true;
            }

            if (updates.width && !updates.framingProfiles) {
                updatedPanel.framingProfiles.top.length = updates.width;
                updatedPanel.framingProfiles.bottom.length = updates.width;
            }
             if (updates.height && !updates.framingProfiles) {
                updatedPanel.framingProfiles.left.length = updates.height;
                updatedPanel.framingProfiles.right.length = updates.height;
            }

            newPanels[panelIndex] = updatedPanel;
            panelUpdated = true;
        }
        
        if (panelUpdated && needsReposition) {
            return repositionPanels(newPanels);
        } else if (panelUpdated) {
          return newPanels;
        }

        return prev;
    });
  };

  const deletePanel = (id: string) => {
      setPanels((prev) => {
        const panelsToDelete = new Set<string>();
        const queue = [id];

        while(queue.length > 0) {
          const currentId = queue.shift()!;
          panelsToDelete.add(currentId);
          prev.forEach(p => {
            if (p.attachedTo === currentId) {
              queue.push(p.id);
            }
          });
        }
        
        const remainingPanels = prev.filter((p) => !panelsToDelete.has(p.id));

        if (selectedPanelId && panelsToDelete.has(selectedPanelId)) {
            const panelToRemove = prev.find(p => p.id === id);
            const parent = prev.find(p => p.id === panelToRemove?.attachedTo);
            if (parent) {
              setSelectedPanelId(parent.id);
            } else {
              const remainingRootPanels = remainingPanels.filter(p => !p.attachedTo).sort((a,b) => (a.creationTime || 0) - (b.creationTime || 0));
              setSelectedPanelId(remainingRootPanels.length > 0 ? remainingRootPanels[0].id : null);
            }
        }

        return repositionPanels(remainingPanels);
      });
  };

  const exportToPng = () => {
    if (sceneViewerRef.current) {
      sceneViewerRef.current.exportToPng();
    }
  };

  const exportToExcel = () => {
    const workbook = XLSX.utils.book_new();

    // --- Framing Profiles Sheet ---
    const profilesData: any[] = [];
    profilesData.push(['Panel ID', 'Profile Side', 'Profile Type', 'Length (mm)']); // Header row

    const profileTypeNames: Record<ProfileType, string> = {
      'wide-u': 'Профиль П широкий',
      'narrow-u': 'Профиль П узкий',
      'frame': 'Профиль рамы',
    };

    panels.forEach(panel => {
      (Object.keys(panel.framingProfiles) as FramingProfileSide[]).forEach(side => {
        const profile = panel.framingProfiles[side];
        if (profile.enabled) {
          profilesData.push([
            panel.id,
            side,
            profileTypeNames[profile.profileType],
            profile.length,
          ]);
        }
      });
    });
    const profilesWorksheet = XLSX.utils.aoa_to_sheet(profilesData);
    XLSX.utils.book_append_sheet(workbook, profilesWorksheet, 'Framing Profiles');

    // --- Panel Dimensions Sheet ---
    const panelsData: any[] = [];
    panelsData.push(['Panel ID', 'Type', 'Width (mm)', 'Height (mm)']); // Header row
    
    const panelTypeNames: Record<PanelType, string> = {
        'facade': 'Facade',
        'leaf': 'Leaf',
        'side': 'Side Panel'
    };

    panels.forEach(panel => {
        panelsData.push([
            panel.id,
            panelTypeNames[panel.type],
            panel.width,
            panel.height
        ]);
    });
    const panelsWorksheet = XLSX.utils.aoa_to_sheet(panelsData);
    XLSX.utils.book_append_sheet(workbook, panelsWorksheet, 'Panel Dimensions');

    // --- Hardware Sheet ---
    const hardwareData: any[] = [];
    hardwareData.push(['Panel ID', 'Item', 'Quantity']); // Header row

    panels.forEach(panel => {
        if (panel.legs > 0) {
            hardwareData.push([panel.id, 'Leg', panel.legs]);
        }
        if (panel.type === 'leaf') {
            if (panel.hinges && panel.hinges > 0) {
                hardwareData.push([panel.id, 'Hinge', panel.hinges]);
            }
            if (panel.lock) {
                hardwareData.push([panel.id, 'Handle', 1]);
                hardwareData.push([panel.id, 'Latch', 1]);
            }
        }
    });
    const hardwareWorksheet = XLSX.utils.aoa_to_sheet(hardwareData);
    XLSX.utils.book_append_sheet(workbook, hardwareWorksheet, 'Hardware');


    // --- Export ---
    XLSX.writeFile(workbook, 'partition_details.xlsx');
  };


  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader>
          <div className="flex items-center gap-2">
            <Move3d className="text-primary-foreground size-8 p-1 bg-primary rounded-lg" />
            <h1 className="text-xl font-headline font-semibold">
              PartitionCalc 3D
            </h1>
          </div>
        </SidebarHeader>
        <SidebarContent className="p-2">
          <SidebarGroup>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add Panels</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                <Button onClick={() => addPanel('facade')} variant="outline">
                  <LayoutTemplate className="mr-2" /> Add Facade
                </Button>
                <Button onClick={() => addPanel('leaf')} variant="outline">
                  <DoorOpen className="mr-2" /> Add Leaf
                </Button>
                <Button
                  onClick={() => addPanel('side')}
                  variant="outline"
                  disabled={!selectedPanel}
                >
                  <PanelRight className="mr-2" /> Add Side Panel
                </Button>
              </CardContent>
            </Card>
          </SidebarGroup>
          {selectedPanel && (
            <SidebarGroup className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex justify-between items-center">
                    <span>Properties</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deletePanel(selectedPanel.id)}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4">
                  <div>
                    <span className="font-semibold font-headline">
                      {selectedPanel.type.charAt(0).toUpperCase() + selectedPanel.type.slice(1)} Panel
                    </span>
                    <p className="text-xs text-muted-foreground">{selectedPanel.id}</p>
                  </div>
                  <Separator />
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label htmlFor="width">Width (mm)</Label>
                      <Input
                        id="width"
                        type="number"
                        value={selectedPanel.width}
                        onChange={(e) => updatePanel(selectedPanel.id, { width: parseFloat(e.target.value) || 0 })}
                        step="10"
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="height">Height (mm)</Label>
                      <Input
                        id="height"
                        type="number"
                        value={selectedPanel.height}
                        onChange={(e) => updatePanel(selectedPanel.id, { height: parseFloat(e.target.value) || 0 })}
                        step="10"
                      />
                    </div>
                  </div>
                   <div className="grid grid-cols-2 gap-4">
                      <div className="grid gap-2">
                        <Label htmlFor="rotation">Rotation (°)</Label>
                        <div className="flex items-center gap-2">
                           <RotateCw className="size-4 text-muted-foreground" />
                           <Input
                            id="rotation"
                            type="number"
                            value={Math.round(selectedPanel.rotation.y * (180 / Math.PI))}
                            onChange={(e) => {
                              const newRotationY = parseFloat(e.target.value) || 0;
                              updatePanel(selectedPanel.id, {
                                rotation: { ...selectedPanel.rotation, y: newRotationY * (Math.PI / 180) },
                              });
                            }}
                            step="1"
                            disabled={selectedPanel.type === 'side' || (!!selectedPanel.attachedTo && selectedPanel.type !== 'side')}
                          />
                        </div>
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="rotation-pivot">Pivot Point</Label>
                         <Select
                          value={selectedPanel.rotationPivot}
                          onValueChange={(val: RotationPivot) => updatePanel(selectedPanel.id, { rotationPivot: val })}
                           disabled={!!selectedPanel.attachedTo}
                        >
                          <SelectTrigger id="rotation-pivot">
                            <SelectValue placeholder="Select pivot" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="left">Left</SelectItem>
                            <SelectItem value="center">Center</SelectItem>
                            <SelectItem value="right">Right</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="grid gap-2">
                        <Label htmlFor="legs">Legs</Label>
                        <Input
                            id="legs"
                            type="number"
                            value={selectedPanel.legs}
                            onChange={(e) => updatePanel(selectedPanel.id, { legs: parseInt(e.target.value) || 0 })}
                            min="0"
                        />
                        </div>
                        <div className="grid gap-2">
                        <Label htmlFor="leg-position">Leg Position</Label>
                        <Select
                            value={selectedPanel.legPosition}
                            onValueChange={(val: LegPosition) => updatePanel(selectedPanel.id, { legPosition: val })}
                            disabled={selectedPanel.legs === 0}
                        >
                            <SelectTrigger id="leg-position">
                            <SelectValue placeholder="Select position" />
                            </SelectTrigger>
                            <SelectContent>
                            <SelectItem value="distributed">Symmetric</SelectItem>
                            <SelectItem value="left">Left</SelectItem>
                            <SelectItem value="center">Center</SelectItem>
                            <SelectItem value="right">Right</SelectItem>
                            </SelectContent>
                        </Select>
                        </div>
                    </div>
                  {selectedPanel.type === 'side' && selectedPanel.attachmentPosition && (
                    <>
                    <div className="grid gap-2">
                      <Label htmlFor="position">Attachment</Label>
                      <Select
                        value={selectedPanel.attachmentPosition}
                        onValueChange={(val: SidePanelPosition) => updatePanel(selectedPanel.id, { attachmentPosition: val })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select position" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="left">Left Edge</SelectItem>
                          <SelectItem value="center">Center</SelectItem>
                          <SelectItem value="right">Right Edge</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label>Installation</Label>
                      <RadioGroup
                        value={selectedPanel.installation}
                        onValueChange={(value: SidePanelInstallation) => updatePanel(selectedPanel.id, { installation: value })}
                        className="flex space-x-4"
                      >
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="outside" id="outside" />
                          <Label htmlFor="outside">Outside</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="inside" id="inside" />
                          <Label htmlFor="inside">Inside</Label>
                        </div>
                      </RadioGroup>
                    </div>
                    </>
                  )}

                  <Separator />
                  <div className="grid gap-2">
                    <Label>Framing Profiles</Label>
                    <div className="grid gap-4">
                      {(Object.keys(selectedPanel.framingProfiles) as FramingProfileSide[]).map((side) => (
                        <div key={side} className="grid gap-2">
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id={`frame-${side}`}
                              checked={selectedPanel.framingProfiles[side].enabled}
                              onCheckedChange={(checked) =>
                                updatePanel(selectedPanel.id, {
                                  framingProfiles: { 
                                    ...selectedPanel.framingProfiles, 
                                    [side]: { ...selectedPanel.framingProfiles[side], enabled: !!checked }
                                  },
                                })
                              }
                            />
                            <label htmlFor={`frame-${side}`} className="text-sm font-medium leading-none">
                              {side.charAt(0).toUpperCase() + side.slice(1)}
                            </label>
                          </div>
                          {selectedPanel.framingProfiles[side].enabled && (
                            <div className="grid grid-cols-1 gap-2 pl-6">
                              <div className="grid grid-cols-2 items-center gap-2">
                                <Label htmlFor={`frame-type-${side}`} className="text-xs">Type</Label>
                                <Select
                                  value={selectedPanel.framingProfiles[side].profileType}
                                  onValueChange={(val: ProfileType) =>
                                    updatePanel(selectedPanel.id, {
                                      framingProfiles: {
                                        ...selectedPanel.framingProfiles,
                                        [side]: { ...selectedPanel.framingProfiles[side], profileType: val },
                                      },
                                    })
                                  }
                                >
                                  <SelectTrigger id={`frame-type-${side}`} className="h-8">
                                    <SelectValue placeholder="Select type" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="wide-u">Профиль П широкий</SelectItem>
                                    <SelectItem value="narrow-u">Профиль П узкий</SelectItem>
                                    <SelectItem value="frame">Профиль рамы</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="grid grid-cols-2 items-center gap-2">
                                <Label htmlFor={`frame-length-${side}`} className="text-xs">Length (mm)</Label>
                                <Input
                                  id={`frame-length-${side}`}
                                  type="number"
                                  value={selectedPanel.framingProfiles[side].length}
                                  onChange={(e) =>
                                    updatePanel(selectedPanel.id, {
                                      framingProfiles: {
                                        ...selectedPanel.framingProfiles,
                                        [side]: { ...selectedPanel.framingProfiles[side], length: parseFloat(e.target.value) || 0 },
                                      },
                                    })
                                  }
                                  step="10"
                                  className="h-8"
                                />
                              </div>
                              <div className="grid grid-cols-2 items-center gap-2">
                                  <Label htmlFor={`frame-ext-${side}`} className="text-xs">Extension</Label>
                                  <Select
                                      value={selectedPanel.framingProfiles[side].extensionDirection}
                                      onValueChange={(val) =>
                                          updatePanel(selectedPanel.id, {
                                              framingProfiles: {
                                                  ...selectedPanel.framingProfiles,
                                                  [side]: { ...selectedPanel.framingProfiles[side], extensionDirection: val as any },
                                              },
                                          })
                                      }
                                  >
                                      <SelectTrigger id={`frame-ext-${side}`} className="h-8">
                                          <SelectValue placeholder="Select direction" />
                                      </SelectTrigger>
                                      <SelectContent>
                                          {side === 'top' || side === 'bottom' ? (
                                              <>
                                                  <SelectItem value="left">Left</SelectItem>
                                                  <SelectItem value="right">Right</SelectItem>
                                                  <SelectItem value="symmetric">Symmetric</SelectItem>
                                              </>
                                          ) : (
                                              <>
                                                  <SelectItem value="up">Up</SelectItem>
                                                  <SelectItem value="down">Down</SelectItem>
                                                  <SelectItem value="symmetric">Symmetric</SelectItem>
                                              </>
                                          )}
                                      </SelectContent>
                                  </Select>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {selectedPanel.type === 'leaf' && (
                    <>
                      <Separator />
                      <div className="grid gap-4">
                        <Label>Hardware</Label>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="grid gap-2">
                            <Label htmlFor="hinges">Hinges</Label>
                            <Input
                                id="hinges"
                                type="number"
                                value={selectedPanel.hinges}
                                onChange={(e) => updatePanel(selectedPanel.id, { hinges: parseInt(e.target.value) || 2 })}
                                min="2"
                              />
                          </div>
                           <div className="flex items-end space-x-2">
                            <div className="grid gap-2 w-full">
                              <Label htmlFor="lock">Lock</Label>
                              <div className="flex items-center space-x-2 mt-2">
                                <Checkbox
                                  id="lock"
                                  checked={!!selectedPanel.lock}
                                  onCheckedChange={(checked) => updatePanel(selectedPanel.id, { lock: !!checked })}
                                />
                                <label htmlFor="lock" className="text-sm font-medium leading-none">
                                  Handle & Latch
                                </label>
                              </div>
                             </div>
                          </div>
                        </div>

                      </div>
                      <Separator />
                      <div className="grid gap-2">
                        <Label>Opening</Label>
                        <RadioGroup 
                          defaultValue="right"
                          value={selectedPanel.openingDirection}
                          onValueChange={(value: OpeningDirection) => updatePanel(selectedPanel.id, { openingDirection: value })}
                          className="flex space-x-4"
                        >
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="left" id="left" />
                            <Label htmlFor="left">Left</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="right" id="right" />
                            <Label htmlFor="right">Right</Label>
                          </div>
                        </RadioGroup>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </SidebarGroup>
          )}
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <div className="flex-1 relative">
          <div className="absolute top-2 left-2 z-10">
            <SidebarTrigger />
          </div>
          <div className="absolute top-2 right-2 z-10 flex gap-2">
             <Button onClick={exportToExcel}>
              <FileSpreadsheet className="mr-2" />
              Export Excel
            </Button>
            <Button onClick={exportToPng}>
              <FileDown className="mr-2" />
              Export PNG
            </Button>
          </div>
          <SceneViewer
            ref={sceneViewerRef}
            panels={panels}
            selectedPanelId={selectedPanelId}
            onPanelSelect={setSelectedPanelId}
          />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
