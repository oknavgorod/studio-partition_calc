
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
import type { Panel, PanelType, SidePanelPosition, FramingProfileSide, OpeningDirection, RotationPivot, SidePanelInstallation, VerticalProfileExtension, HorizontalProfileExtension } from './types';
import {
  DoorOpen,
  FileDown,
  LayoutTemplate,
  Move3d,
  PanelRight,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { PANEL_THICKNESS } from '@/lib/constants';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';

const PANEL_GAP = 20; // 20mm gap between facade panels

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
      .filter((p) => p.type === 'facade' || p.type === 'leaf')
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

    return currentPanels.map(p => facadeMap.get(p.id) || p);
  }, []);

  const calculateSidePanelPosition = useCallback((facade: Panel, sidePanel: Panel) => {
    let x = facade.position.x;
    const position = sidePanel.attachmentPosition!;
    const sidePanelWidth = sidePanel.width;
    const installation = sidePanel.installation!;

    if (position === 'left') {
        x -= facade.width / 2;
    } else if (position === 'right') {
        x += facade.width / 2;
    }

    const zSign = installation === 'outside' ? 1 : -1;
    const z = facade.position.z + (zSign * (sidePanelWidth / 2 + PANEL_THICKNESS / 2));
    return { x, z };
  }, []);

  const repositionPanels = useCallback((panelsToUpdate: Panel[]): Panel[] => {
      let repositioned = calculateFacadePositions(panelsToUpdate);

      repositioned = repositioned.map(panel => {
          if (panel.type === 'side' && panel.attachedTo) {
              const facade = repositioned.find(f => f.id === panel.attachedTo);
              if (facade) {
                  const { x, z } = calculateSidePanelPosition(facade, panel);
                  return { ...panel, position: { ...panel.position, x, z } };
              }
          }
          return panel;
      });

      return repositioned;
  }, [calculateFacadePositions, calculateSidePanelPosition]);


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
                top: { enabled: false, length: 0, extensionDirection: 'left' },
                bottom: { enabled: false, length: 0, extensionDirection: 'left' },
                left: { enabled: false, length: 0, extensionDirection: 'down' },
                right: { enabled: false, length: 0, extensionDirection: 'down' },
            },
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            rotationPivot: 'center',
        };

        if (type === 'leaf') {
            newPanel.hinges = true;
            newPanel.lock = true;
            newPanel.openingDirection = 'right';
        }

        if (type === 'facade' || type === 'leaf') {
             // Position will be set by repositionPanels
             newPanel.position = { x: 0, y: newPanel.height! / 2, z: 0 };
        }

        if (type === 'side' && selectedPanel && (selectedPanel.type === 'facade' || selectedPanel.type === 'leaf')) {
            newPanel.attachedTo = selectedPanel.id;
            newPanel.attachmentPosition = 'right';
            newPanel.installation = 'outside';
            newPanel.width = 1000;
            newPanel.height = selectedPanel.height;
            const { x, z } = calculateSidePanelPosition(selectedPanel, newPanel as Panel);
            newPanel.position = { x, y: newPanel.height! / 2, z };
            newPanel.rotation = { x: 0, y: Math.PI / 2, z: 0 };
        } else if (type === 'side') {
            alert('Please select a facade or leaf panel to attach the side panel to.');
            return prevPanels;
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
        const updatedPanels = prev.map(p => {
            if (p.id === id) {
                panelUpdated = true;
                const updatedPanel = { ...p, ...updates };

                if (updates.width !== undefined && (p.type === 'facade' || p.type === 'leaf' || p.type === 'side')) {
                  needsReposition = true;
                }

                if (updates.attachmentPosition !== undefined) {
                  needsReposition = true;
                }
                
                if (updates.installation !== undefined) {
                  needsReposition = true;
                }

                if (updates.width && !updates.framingProfiles) {
                    updatedPanel.framingProfiles.top.length = updates.width;
                    updatedPanel.framingProfiles.bottom.length = updates.width;
                }
                if (updates.height && !updates.framingProfiles) {
                    updatedPanel.framingProfiles.left.length = updates.height;
                    updatedPanel.framingProfiles.right.length = updates.height;
                    
                    // Update heights of attached side panels
                    const attachedSidePanels = prev.filter(sp => sp.type === 'side' && sp.attachedTo === id);
                    attachedSidePanels.forEach(sp => {
                      const sidePanelIndex = prev.findIndex(item => item.id === sp.id);
                      if (sidePanelIndex > -1) {
                         prev[sidePanelIndex] = {...prev[sidePanelIndex], height: updatedPanel.height};
                      }
                    });
                }
                return updatedPanel;
            }
            return p;
        });

        if (panelUpdated && needsReposition) {
            return repositionPanels(updatedPanels);
        } else if (panelUpdated) {
          // For changes that don't affect layout (like framing profiles), just update state
          return updatedPanels;
        }

        return prev;
    });
  };

  const deletePanel = (id: string) => {
      setPanels((prev) => {
        // Also delete side panels attached to the deleted facade/leaf
        const panelsToDelete = new Set<string>([id]);
        const panelToDelete = prev.find(p => p.id === id);
        if (panelToDelete && (panelToDelete.type === 'facade' || panelToDelete.type === 'leaf')) {
          prev.forEach(p => {
            if (p.type === 'side' && p.attachedTo === id) {
              panelsToDelete.add(p.id);
            }
          });
        }

        const remainingPanels = prev.filter((p) => !panelsToDelete.has(p.id));

        if (selectedPanelId && panelsToDelete.has(selectedPanelId)) {
            setSelectedPanelId(null);
        }

        return repositionPanels(remainingPanels);
      });
  };

  const exportToPng = () => {
    if (sceneViewerRef.current) {
      const dataUrl = sceneViewerRef.current.exportToPng();
      if (dataUrl) {
        const link = document.createElement('a');
        link.download = 'partition-design.png';
        link.href = dataUrl;
        link.click();
      }
    }
  };

  // When selected panel is a side panel, find its parent facade/leaf to update its height.
  useEffect(() => {
    if (selectedPanel && selectedPanel.type === 'side' && selectedPanel.attachedTo) {
      const parentFacade = panels.find(p => p.id === selectedPanel.attachedTo);
      if (parentFacade && selectedPanel.height !== parentFacade.height) {
        updatePanel(selectedPanel.id, { height: parentFacade.height });
      }
    }
  }, [panels, selectedPanel, updatePanel]);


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
                  disabled={!selectedPanel || (selectedPanel.type !== 'facade' && selectedPanel.type !== 'leaf')}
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
                        disabled={selectedPanel.type === 'side'}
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
                          />
                        </div>
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="rotation-pivot">Pivot Point</Label>
                         <Select
                          value={selectedPanel.rotationPivot}
                          onValueChange={(val: RotationPivot) => updatePanel(selectedPanel.id, { rotationPivot: val })}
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
                      <div className="grid gap-2">
                        <Label>Hardware</Label>
                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id="hinges"
                            checked={!!selectedPanel.hinges}
                            onCheckedChange={(checked) => updatePanel(selectedPanel.id, { hinges: !!checked })}
                          />
                          <label htmlFor="hinges" className="text-sm font-medium leading-none">
                            Hinges
                          </label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id="lock"
                            checked={!!selectedPanel.lock}
                            onCheckedChange={(checked) => updatePanel(selectedPanel.id, { lock: !!checked })}
                          />
                          <label htmlFor="lock" className="text-sm font-medium leading-none">
                            Lock
                          </label>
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
          <div className="absolute top-2 right-2 z-10">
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
