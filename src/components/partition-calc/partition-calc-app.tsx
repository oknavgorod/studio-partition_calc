
'use client';

import { useState, useMemo } from 'react';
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
import type { Panel, PanelType, SidePanelPosition, FramingProfileSide } from './types';
import {
  DoorOpen,
  FileDown,
  LayoutTemplate,
  Move3d,
  PanelRight,
  Trash2,
} from 'lucide-react';
import { PANEL_THICKNESS } from '@/lib/constants';

export default function PartitionCalcApp() {
  const [panels, setPanels] = useState<Panel[]>([]);
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);

  const selectedPanel = useMemo(
    () => panels.find((p) => p.id === selectedPanelId) || null,
    [panels, selectedPanelId]
  );

  const addPanel = (type: PanelType) => {
    const newPanel: Partial<Panel> & { type: PanelType } = {
      id: `panel_${Date.now()}`,
      type,
      width: type === 'leaf' ? 800 : 1200,
      height: 2100,
      framingProfiles: {
        top: { enabled: false, length: 0 },
        bottom: { enabled: false, length: 0 },
        left: { enabled: false, length: 0 },
        right: { enabled: false, length: 0 },
      },
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    };

    if (type === 'leaf') {
      newPanel.hinges = true;
      newPanel.lock = true;
    }

    if (type === 'facade' || type === 'leaf') {
      const xOffset = panels
        .filter((p) => p.type === 'facade' || p.type === 'leaf')
        .reduce((acc, p) => acc + p.width + 20, 0); // 20mm gap
      newPanel.position = { x: xOffset + newPanel.width! / 2, y: newPanel.height! / 2, z: 0 };
    }

    if (type === 'side' && selectedPanel && selectedPanel.type === 'facade') {
      newPanel.attachedTo = selectedPanel.id;
      newPanel.attachmentPosition = 'right';
      newPanel.width = 1000; // depth of side panel
      newPanel.height = selectedPanel.height;
      const { x, z } = calculateSidePanelPosition(
        selectedPanel,
        'right',
        newPanel.width
      );
      newPanel.position = { x, y: newPanel.height! / 2, z };
      newPanel.rotation = { x: 0, y: Math.PI / 2, z: 0 };
    } else if (type === 'side') {
      alert('Please select a facade panel to attach the side panel to.');
      return;
    }

    const finalPanel = newPanel as Panel;
    finalPanel.framingProfiles.top.length = finalPanel.width;
    finalPanel.framingProfiles.bottom.length = finalPanel.width;
    finalPanel.framingProfiles.left.length = finalPanel.height;
    finalPanel.framingProfiles.right.length = finalPanel.height;

    setPanels((prev) => [...prev, finalPanel]);
    setSelectedPanelId(finalPanel.id!);
  };

  const updatePanel = (id: string, updates: Partial<Panel>) => {
    setPanels((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const updatedPanel = { ...p, ...updates };

          if (updates.width && !updates.framingProfiles) {
            updatedPanel.framingProfiles.top.length = updates.width;
            updatedPanel.framingProfiles.bottom.length = updates.width;
          }
          if (updates.height && !updates.framingProfiles) {
            updatedPanel.framingProfiles.left.length = updates.height;
            updatedPanel.framingProfiles.right.length = updates.height;
          }

          if (
            p.type === 'side' &&
            (updates.attachmentPosition !== undefined || updates.width)
          ) {
            const facade = panels.find((f) => f.id === p.attachedTo);
            if (facade) {
              const { x, z } = calculateSidePanelPosition(
                facade,
                updatedPanel.attachmentPosition!,
                updatedPanel.width
              );
              updatedPanel.position = { ...updatedPanel.position, x, z };
            }
          }
          return updatedPanel;
        }
        return p;
      })
    );
  };
  
  const calculateSidePanelPosition = (facade: Panel, position: SidePanelPosition, sidePanelWidth: number) => {
    let x = facade.position.x;
    if (position === 'left') {
        x -= facade.width / 2;
    } else if (position === 'right') {
        x += facade.width / 2;
    }
    const z = facade.position.z - sidePanelWidth / 2 - PANEL_THICKNESS / 2;
    return { x, z };
  };

  const deletePanel = (id: string) => {
    setPanels((prev) => prev.filter((p) => p.id !== id));
    setSelectedPanelId(null);
  };

  const exportToPdf = () => {
    console.log('Exporting to PDF...');
    alert('PDF export functionality is not yet implemented.');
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
                  disabled={!selectedPanel || selectedPanel.type !== 'facade'}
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
                  {selectedPanel.type === 'side' && (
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
                  )}

                  <Separator />
                  <div className="grid gap-2">
                    <Label>Framing Profiles</Label>
                    <div className="grid gap-4">
                      {Object.keys(selectedPanel.framingProfiles).map((side) => (
                        <div key={side} className="grid gap-2">
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id={`frame-${side}`}
                              checked={selectedPanel.framingProfiles[side as FramingProfileSide].enabled}
                              onCheckedChange={(checked) =>
                                updatePanel(selectedPanel.id, {
                                  framingProfiles: { 
                                    ...selectedPanel.framingProfiles, 
                                    [side]: { ...selectedPanel.framingProfiles[side as FramingProfileSide], enabled: !!checked }
                                  },
                                })
                              }
                            />
                            <label htmlFor={`frame-${side}`} className="text-sm font-medium leading-none">
                              {side.charAt(0).toUpperCase() + side.slice(1)}
                            </label>
                          </div>
                          {selectedPanel.framingProfiles[side as FramingProfileSide].enabled && (
                            <div className="grid grid-cols-2 items-center gap-2 pl-6">
                              <Label htmlFor={`frame-length-${side}`} className="text-xs">Length (mm)</Label>
                              <Input
                                id={`frame-length-${side}`}
                                type="number"
                                value={selectedPanel.framingProfiles[side as FramingProfileSide].length}
                                onChange={(e) =>
                                  updatePanel(selectedPanel.id, {
                                    framingProfiles: {
                                      ...selectedPanel.framingProfiles,
                                      [side]: { ...selectedPanel.framingProfiles[side as FramingProfileSide], length: parseFloat(e.target.value) || 0 },
                                    },
                                  })
                                }
                                step="10"
                                className="h-8"
                              />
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
            <Button onClick={exportToPdf}>
              <FileDown className="mr-2" />
              Export PDF
            </Button>
          </div>
          <SceneViewer
            panels={panels}
            selectedPanelId={selectedPanelId}
            onPanelSelect={setSelectedPanelId}
          />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
