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
import type { Panel, PanelType, SidePanelPosition, FramingProfileSide, OpeningDirection, RotationPivot, SidePanelInstallation, VerticalProfileExtension, HorizontalProfileExtension, ProfileType } from './types';
import {
  DoorOpen,
  FileDown,
  LayoutTemplate,
  Move3d,
  PanelRight,
  RotateCw,
  Trash2,
  FileSpreadsheet,
  Box,
  FileJson,
} from 'lucide-react';
import { PANEL_THICKNESS } from '@/lib/constants';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import * as ExcelJS from 'exceljs';
import DxfWriter from 'dxf-writer';


const PANEL_GAP = 0; // 0mm gap between facade panels

export default function PartitionCalcApp() {
  const [panels, setPanels] = useState<Panel[]>([]);
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const sceneViewerRef = useRef<SceneViewerHandle>(null);

  const selectedPanel = useMemo(
    () => panels.find((p) => p.id === selectedPanelId) || null,
    [panels, selectedPanelId]
  );
  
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
    const panelMap = new Map(panelsToUpdate.map(p => [p.id, { ...p }]));

    const inlinePanels = Array.from(panelMap.values()).filter(p => p.type === 'facade' || p.type === 'leaf');
    inlinePanels.sort((a,b) => (a.creationTime || 0) - (b.creationTime || 0));
    
    // Center the whole inline structure
    const totalInlineWidth = inlinePanels.reduce((sum, p) => sum + p.width, 0) + Math.max(0, inlinePanels.length - 1) * PANEL_GAP;
    let currentX = -totalInlineWidth / 2;

    inlinePanels.forEach(panel => {
        const panelToUpdate = panelMap.get(panel.id)!;
        panelToUpdate.position.x = currentX + panel.width / 2;
        panelToUpdate.position.z = 0;
        panelToUpdate.rotation.y = 0;
        currentX += panel.width + PANEL_GAP;
    });
    
    const sidePanels = Array.from(panelMap.values()).filter(p => p.type === 'side');
    sidePanels.forEach(sidePanel => {
        const sidePanelToUpdate = panelMap.get(sidePanel.id)!;
        const parent = panelMap.get(sidePanelToUpdate.attachedTo!);
        if (parent) {
            const { x, z } = calculateSidePanelPosition(parent, sidePanelToUpdate);
            sidePanelToUpdate.position.x = x;
            sidePanelToUpdate.position.z = z;
            sidePanelToUpdate.rotation.y = parent.rotation.y + Math.PI / 2;
        }
    });

    return Array.from(panelMap.values());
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
        };

        newPanel.height = selectedPanel ? selectedPanel.height : 2100;
        newPanel.position!.y = newPanel.height / 2;

        if (type === 'leaf') {
            newPanel.hinges = 2;
            newPanel.lock = true;
            newPanel.openingDirection = 'right';
        }
        
        if (type !== 'facade') {
            if (selectedPanel) {
                newPanel.attachedTo = selectedPanel.id;
            } else if (type === 'side') {
                alert('Please select a panel to attach the side panel to.');
                return prevPanels;
            }
        }
        
        if (selectedPanel) {
            newPanel.height = selectedPanel.height; // Inherit height
            newPanel.position!.y = selectedPanel.position.y;
            
            if (type === 'side') {
                newPanel.attachmentPosition = 'right';
                newPanel.installation = 'outside';
                newPanel.width = 1000;
                newPanel.rotation = { ...selectedPanel.rotation, y: selectedPanel.rotation.y + Math.PI / 2 };
            } else if (type === 'facade' || type === 'leaf') {
                 newPanel.rotation = { ...selectedPanel.rotation };
            }
        } else {
             newPanel.position = { x: 0, y: newPanel.height! / 2, z: 0 };
        }

        const finalPanel = newPanel as Panel;
        finalPanel.framingProfiles.top.length = finalPanel.width;
        finalPanel.framingProfiles.bottom.length = finalPanel.width;
        finalPanel.framingProfiles.left.length = finalPanel.height;
        finalPanel.framingProfiles.right.length = finalPanel.height;

        newPanels.push(finalPanel);
        
        const repositioned = repositionPanels(newPanels);
        const addedPanelInRepositioned = repositioned.find(p => p.id === finalPanel.id);
        
        if (addedPanelInRepositioned) {
          setSelectedPanelId(addedPanelInRepositioned.id);
        } else {
           setSelectedPanelId(finalPanel.id);
        }
        
        return repositioned;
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
            
            // Propagate height change to all panels for simplicity
            newPanels = newPanels.map(p => {
              if (p.height !== newHeight) {
                return {
                  ...p,
                  height: newHeight,
                  position: { ...p.position, y: newHeight / 2 },
                  framingProfiles: {
                    ...p.framingProfiles,
                    left: { ...p.framingProfiles.left, length: newHeight },
                    right: { ...p.framingProfiles.right, length: newHeight },
                  }
                };
              }
              return p;
            });
            panelUpdated = true;
        }

        const panelIndex = newPanels.findIndex(p => p.id === id);
        if (panelIndex !== -1) {
            const oldPanel = newPanels[panelIndex];
            const updatedPanel = { ...oldPanel, ...updates };
            newPanels[panelIndex] = updatedPanel;

            if (updates.width !== undefined || updates.attachmentPosition !== undefined || updates.installation !== undefined || (updates.rotation && updates.rotation.y !== oldPanel.rotation.y)) {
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

  const exportToGltf = () => {
    if (sceneViewerRef.current) {
      sceneViewerRef.current.exportToGltf();
    }
  };

  const exportToDxf = () => {
    const writer = new DxfWriter();
    let xOffset = 0;
    const spacing = 100; // 100mm spacing

    panels.forEach(panel => {
      const { width, height } = panel;
      const points = [
        [xOffset, 0],
        [xOffset + width, 0],
        [xOffset + width, height],
        [xOffset, height]
      ];
      writer.addLwPolyline(points, { closed: true });

      const textHeight = Math.min(width, height) * 0.05; // 5% of smallest dimension
      writer.addText(
        xOffset + width / 2,
        height / 2,
        textHeight,
        0, // rotation
        `${width.toFixed(0)}x${height.toFixed(0)}`,
        'center', // horizontal alignment
        'middle'  // vertical alignment
      );

      xOffset += width + spacing;
    });

    const dxfString = writer.getString();
    const blob = new Blob([dxfString], { type: 'application/dxf' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'panels.dxf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportToExcel = async () => {
    if (!sceneViewerRef.current) {
        return;
    }
    
    const imageDataUrl = sceneViewerRef.current.getPngDataUrl();
    if (!imageDataUrl) {
        console.error("Could not generate image for Excel export.");
        return;
    }

    const workbook = new ExcelJS.Workbook();

    // --- Карта комплектации Sheet ---
    const configMapSheetName = "Карта комплектации";

    const totalPanels = panels.length;
    const totalArea = panels.reduce((acc, p) => acc + (p.width * p.height) / 1_000_000, 0);

    const facadeAndLeafPanels = panels.filter(p => p.type === 'facade' || p.type === 'leaf');
    let minX = 0, maxX = 0;
    if (facadeAndLeafPanels.length > 0) {
        minX = Math.min(...facadeAndLeafPanels.map(p => p.position.x - p.width / 2));
        maxX = Math.max(...facadeAndLeafPanels.map(p => p.position.x + p.width / 2));
    }
    const totalWidth = maxX - minX;

    const mainHeight = panels.length > 0 ? panels[0].height : 0;
    const legHeight = 170; // Standard leg height from image
    const totalStructureHeight = mainHeight + legHeight;
    
    const sidePanelWidth = panels.find(p => p.type === 'side')?.width || 0;
    const constructionArea = (totalWidth * totalStructureHeight) / 1_000_000;

    const worksheet = workbook.addWorksheet(configMapSheetName);
    
    const imageId = workbook.addImage({
        base64: imageDataUrl,
        extension: 'png',
    });
    worksheet.addImage(imageId, 'A6:C16');

    worksheet.mergeCells('A1:E1');
    worksheet.getCell('A1').value = 'Карта комплектации';
    worksheet.getCell('A1').font = { size: 16, bold: true };
    worksheet.getCell('A1').alignment = { horizontal: 'center' };

    worksheet.getCell('A3').value = "Количество:";
    worksheet.getCell('B3').value = totalPanels;
    worksheet.getCell('A4').value = "Площадь:";
    worksheet.getCell('B4').value = totalArea.toFixed(2).replace('.', ',');

    worksheet.getCell('D6').value = "Наименование";
    worksheet.getCell('E6').value = "Конструкция 1";
    worksheet.getCell('D7').value = "Количество";
    worksheet.getCell('E7').value = 1;
    worksheet.getCell('D8').value = "Размер";
    worksheet.getCell('E8').value = `${totalWidth.toFixed(0)} * ${totalStructureHeight} (${mainHeight}+${legHeight})${sidePanelWidth > 0 ? ` * ${sidePanelWidth}` : ''}`;
    worksheet.getCell('D9').value = "Площадь";
    worksheet.getCell('E9').value = constructionArea.toFixed(2).replace('.', ',');
    worksheet.getCell('D11').value = "Цвет ДСП";
    worksheet.getCell('E11').value = "Холодный серый";
    worksheet.getCell('D12').value = "Цвет профиля";
    worksheet.getCell('E12').value = "Анод";
    worksheet.getCell('D13').value = "Цвет фурнитуры";
    worksheet.getCell('E13').value = "Серый";

    worksheet.columns = [
        { width: 15 }, { width: 15 }, { width: 15 },
        { width: 15 }, { width: 30 },
    ];


    // --- Framing Profiles Sheet ---
    const profilesWorksheet = workbook.addWorksheet('Framing Profiles');
    profilesWorksheet.addRow(['Panel ID', 'Profile Side', 'Profile Type', 'Length (mm)']);
    profilesWorksheet.getRow(1).font = { bold: true };

    const profileTypeNames: Record<ProfileType, string> = {
      'wide-u': 'Профиль П широкий',
      'narrow-u': 'Профиль П узкий',
      'frame': 'Профиль рамы',
    };

    panels.forEach(panel => {
      (Object.keys(panel.framingProfiles) as FramingProfileSide[]).forEach(side => {
        const profile = panel.framingProfiles[side];
        if (profile.enabled) {
          profilesWorksheet.addRow([
            panel.id,
            side,
            profileTypeNames[profile.profileType],
            profile.length,
          ]);
        }
      });
    });

    // --- Panel Dimensions Sheet ---
    const panelsWorksheet = workbook.addWorksheet('Panel Dimensions');
    panelsWorksheet.addRow(['Panel ID', 'Type', 'Width (mm)', 'Height (mm)']);
    panelsWorksheet.getRow(1).font = { bold: true };
    
    const panelTypeNames: Record<PanelType, string> = {
        'facade': 'Facade',
        'leaf': 'Leaf',
        'side': 'Side Panel'
    };

    panels.forEach(panel => {
        panelsWorksheet.addRow([
            panel.id,
            panelTypeNames[panel.type],
            panel.width,
            panel.height
        ]);
    });

    // --- Hardware Sheet ---
    const hardwareWorksheet = workbook.addWorksheet('Hardware');
    hardwareWorksheet.addRow(['Panel ID', 'Item', 'Quantity']);
    hardwareWorksheet.getRow(1).font = { bold: true };

    panels.forEach(panel => {
        if (panel.type === 'leaf') {
            if (panel.hinges && panel.hinges > 0) {
                hardwareWorksheet.addRow([panel.id, 'Hinge', panel.hinges]);
            }
            if (panel.lock) {
                hardwareWorksheet.addRow([panel.id, 'Handle', 1]);
                hardwareWorksheet.addRow([panel.id, 'Latch', 1]);
            }
        }
        if (panel.legs && panel.legs > 0) {
          hardwareWorksheet.addRow([panel.id, 'Legs', panel.legs]);
        }
    });


    // --- Export ---
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'partition_details.xlsx';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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
                            disabled={selectedPanel.type === 'side' || (!!selectedPanel.attachedTo && (selectedPanel.type === 'facade' || selectedPanel.type === 'leaf'))}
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
                  
                  <Separator/>

                  <div className="grid gap-4">
                    <Label>Hardware</Label>
                     {selectedPanel.type !== 'leaf' && (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="legs">Legs</Label>
                                <Input
                                    id="legs"
                                    type="number"
                                    value={selectedPanel.legs || 0}
                                    onChange={(e) => updatePanel(selectedPanel.id, { legs: parseInt(e.target.value) || 0 })}
                                    min="0"
                                />
                            </div>
                        </div>
                    )}
                    {selectedPanel.type === 'leaf' && (
                      <>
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
                  </div>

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
            <Button onClick={exportToGltf}>
              <Box className="mr-2" />
              Export 3D
            </Button>
            <Button onClick={exportToDxf}>
              <FileJson className="mr-2" />
              Export DXF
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
