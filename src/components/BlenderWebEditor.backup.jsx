import React, { useState, useRef, useEffect } from "react";
import {
  Camera,
  Move,
  RotateCw,
  Square,
  Circle,
  Box,
  Lightbulb,
  Upload,
  Download,
  Trash2,
  Copy,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Grid3x3,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Layers,
  Settings,
} from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { TransformControls } from "three/examples/jsm/controls/TransformControls";

export default function BlenderWebEditor() {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const controlsRef = useRef(null);
  const transformControlsRef = useRef(null);
  const animationFrameRef = useRef(null);
  const objectsRef = useRef([]);
  const selectedObjectRef = useRef(null);

  const [objects, setObjects] = useState([]);
  const [selectedObject, setSelectedObject] = useState(null);
  const [transformMode, setTransformMode] = useState("translate");
  const [viewMode, setViewMode] = useState("perspective");
  const [showGrid, setShowGrid] = useState(true);
  const [shadingMode, setShadingMode] = useState("solid");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [objectProperties, setObjectProperties] = useState({
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  });
  const [materialProperties, setMaterialProperties] = useState({
    color: "#6366f1",
    metalness: 0.3,
    roughness: 0.4,
  });

  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  useEffect(() => {
    selectedObjectRef.current = selectedObject;
  }, [selectedObject]);

  const getSelectableRoot = (object) => {
    if (!object) return null;
    const ids = new Set(objectsRef.current.map((o) => o.id));
    let current = object;
    while (current && current.parent) {
      if (ids.has(current.uuid)) return current;
      if (current.parent === sceneRef.current) break;
      current = current.parent;
    }
    return object;
  };

  // Initialize Three.js scene
  useEffect(() => {
    if (!mountRef.current) return;

    // Scene setup
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a1a);
    sceneRef.current = scene;

    // Camera setup
    const camera = new THREE.PerspectiveCamera(
      50,
      mountRef.current.clientWidth / mountRef.current.clientHeight,
      0.1,
      1000,
    );
    camera.position.set(5, 5, 5);
    cameraRef.current = camera;

    // Renderer setup
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(
      mountRef.current.clientWidth,
      mountRef.current.clientHeight,
    );
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controlsRef.current = controls;

    // Transform controls
    const transformControls = new TransformControls(
      camera,
      renderer.domElement,
    );
    // TransformControls installs its own pointer handlers and can block
    // OrbitControls/selection if left enabled with no selection.
    transformControls.enabled = false;
    transformControls.visible = false;
    transformControls.addEventListener("dragging-changed", (event) => {
      controls.enabled = !event.value;
    });
    transformControls.addEventListener("objectChange", () => {
      if (transformControls.object) {
        updateObjectProperties(transformControls.object);
      }
    });
    scene.add(transformControls);
    transformControlsRef.current = transformControls;

    // Grid
    const gridHelper = new THREE.GridHelper(20, 20, 0x444444, 0x222222);
    gridHelper.name = "grid";
    scene.add(gridHelper);

    // Axis helper
    const axesHelper = new THREE.AxesHelper(5);
    axesHelper.name = "axes";
    scene.add(axesHelper);

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    ambientLight.name = "ambientLight";
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(5, 10, 5);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.name = "mainLight";
    scene.add(directionalLight);

    // Add default cube
    addDefaultCube();

    // Animation loop
    const animate = () => {
      animationFrameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Handle window resize
    const handleResize = () => {
      if (!mountRef.current) return;
      camera.aspect =
        mountRef.current.clientWidth / mountRef.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(
        mountRef.current.clientWidth,
        mountRef.current.clientHeight,
      );
    };
    window.addEventListener("resize", handleResize);

    // Mouse interaction for object selection
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onPointerDown = (event) => {
      // Ignore selection clicks when user is dragging gizmos
      if (transformControlsRef.current?.dragging) return;

      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const candidates = [];
      scene.traverse((obj) => {
        if (obj.isMesh) candidates.push(obj);
      });
      const intersects = raycaster.intersectObjects(candidates, true);

      if (intersects.length === 0) {
        transformControlsRef.current.detach();
        transformControlsRef.current.enabled = false;
        transformControlsRef.current.visible = false;
        setSelectedObject(null);
        return;
      }

      const hit = intersects[0].object;
      const root = getSelectableRoot(hit);
      selectObject(root);
    };

    // Use capture phase so selection still works even if other controls stop propagation.
    renderer.domElement.addEventListener("pointerdown", onPointerDown, true);

    return () => {
      window.removeEventListener("resize", handleResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown, true);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      mountRef.current?.removeChild(renderer.domElement);
      renderer.dispose();
    };
  }, []);

  const addDefaultCube = () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial({ color: 0x6366f1 });
    const cube = new THREE.Mesh(geometry, material);
    cube.castShadow = true;
    cube.receiveShadow = true;
    cube.name = "Cube";
    sceneRef.current.add(cube);

    setObjects((prev) => [
      ...prev,
      {
        id: cube.uuid,
        name: "Cube",
        type: "mesh",
        visible: true,
        object: cube,
      },
    ]);
  };

  const selectObject = (object) => {
    setSelectedObject(object);
    transformControlsRef.current.enabled = true;
    transformControlsRef.current.visible = true;
    transformControlsRef.current.attach(object);
    updateObjectProperties(object);

    // Update material UI when selecting meshes
    if (object?.isMesh) {
      const material = Array.isArray(object.material)
        ? object.material[0]
        : object.material;
      if (material?.color) {
        setMaterialProperties({
          color: `#${material.color.getHexString()}`,
          metalness:
            typeof material.metalness === "number" ? material.metalness : 0,
          roughness:
            typeof material.roughness === "number" ? material.roughness : 1,
        });
      }
    }
  };

  const updateObjectProperties = (object) => {
    setObjectProperties({
      position: {
        x: parseFloat(object.position.x.toFixed(3)),
        y: parseFloat(object.position.y.toFixed(3)),
        z: parseFloat(object.position.z.toFixed(3)),
      },
      rotation: {
        x: parseFloat(((object.rotation.x * 180) / Math.PI).toFixed(2)),
        y: parseFloat(((object.rotation.y * 180) / Math.PI).toFixed(2)),
        z: parseFloat(((object.rotation.z * 180) / Math.PI).toFixed(2)),
      },
      scale: {
        x: parseFloat(object.scale.x.toFixed(3)),
        y: parseFloat(object.scale.y.toFixed(3)),
        z: parseFloat(object.scale.z.toFixed(3)),
      },
    });
  };

  const addPrimitive = (type) => {
    let geometry, material, mesh;

    switch (type) {
      case "cube":
        geometry = new THREE.BoxGeometry(1, 1, 1);
        break;
      case "sphere":
        geometry = new THREE.SphereGeometry(0.5, 32, 32);
        break;
      case "cylinder":
        geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
        break;
      case "plane":
        geometry = new THREE.PlaneGeometry(2, 2);
        break;
      case "torus":
        geometry = new THREE.TorusGeometry(0.5, 0.2, 16, 100);
        break;
      default:
        return;
    }

    material = new THREE.MeshStandardMaterial({
      color: Math.random() * 0xffffff,
      metalness: 0.3,
      roughness: 0.4,
    });
    mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = type.charAt(0).toUpperCase() + type.slice(1);
    mesh.position.set(0, 1, 0);

    sceneRef.current.add(mesh);
    setObjects((prev) => [
      ...prev,
      {
        id: mesh.uuid,
        name: mesh.name,
        type: "mesh",
        visible: true,
        object: mesh,
      },
    ]);
  };

  const loadFile = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const extension = file.name.split(".").pop().toLowerCase();

    if (extension === "gltf" || extension === "glb") {
      const loader = new GLTFLoader();
      const url = URL.createObjectURL(file);

      loader.load(url, (gltf) => {
        const model = gltf.scene;
        model.name = file.name;

        // Center and scale model
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        const scale = 2 / maxDim;

        model.position.sub(center);
        model.scale.multiplyScalar(scale);

        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        sceneRef.current.add(model);
        setObjects((prev) => [
          ...prev,
          {
            id: model.uuid,
            name: file.name,
            type: "model",
            visible: true,
            object: model,
          },
        ]);

        URL.revokeObjectURL(url);
      });
    } else if (extension === "dwg") {
      alert(
        "DWG support requires additional conversion. Consider using DXF format or converting DWG to GLTF using external tools.",
      );
    }
  };

  const deleteSelected = () => {
    if (selectedObject) {
      sceneRef.current.remove(selectedObject);
      setObjects((prev) =>
        prev.filter((obj) => obj.id !== selectedObject.uuid),
      );
      transformControlsRef.current.detach();
      transformControlsRef.current.enabled = false;
      transformControlsRef.current.visible = false;
      setSelectedObject(null);
    }
  };

  const duplicateSelected = () => {
    if (selectedObject) {
      const clone = selectedObject.clone();
      clone.position.x += 1;
      if (clone.isMesh) {
        if (clone.material && typeof clone.material.clone === "function") {
          clone.material = clone.material.clone();
        }
        if (clone.geometry && typeof clone.geometry.clone === "function") {
          clone.geometry = clone.geometry.clone();
        }
      }
      sceneRef.current.add(clone);
      setObjects((prev) => [
        ...prev,
        {
          id: clone.uuid,
          name: clone.name + " Copy",
          type: "mesh",
          visible: true,
          object: clone,
        },
      ]);
    }
  };

  const setGridVisible = (visible) => {
    const grid = sceneRef.current?.getObjectByName("grid");
    if (grid) grid.visible = visible;
  };

  useEffect(() => {
    setGridVisible(showGrid);
  }, [showGrid]);

  const zoomIn = () => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.dollyIn(1.2);
    controls.update();
  };

  const zoomOut = () => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.dollyOut(1.2);
    controls.update();
  };

  const applyMaterialChange = (next) => {
    setMaterialProperties(next);
    const obj = selectedObjectRef.current;
    if (!obj?.isMesh) return;
    const material = Array.isArray(obj.material)
      ? obj.material[0]
      : obj.material;
    if (!material) return;
    if (material.color && typeof next.color === "string") {
      material.color.set(next.color);
    }
    if (typeof material.metalness === "number") {
      material.metalness = Number(next.metalness);
    }
    if (typeof material.roughness === "number") {
      material.roughness = Number(next.roughness);
    }
    material.needsUpdate = true;
  };

  useEffect(() => {
    const onWindowPointerDown = (e) => {
      // Close add menu when clicking outside
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest("[data-add-menu='root']")) return;
      setIsAddMenuOpen(false);
    };
    window.addEventListener("pointerdown", onWindowPointerDown);
    return () => window.removeEventListener("pointerdown", onWindowPointerDown);
  }, []);

  const toggleObjectVisibility = (objectId) => {
    setObjects((prev) =>
      prev.map((obj) => {
        if (obj.id === objectId) {
          obj.object.visible = !obj.object.visible;
          return { ...obj, visible: !obj.visible };
        }
        return obj;
      }),
    );
  };

  const updatePropertyValue = (category, axis, value) => {
    if (!selectedObject) return;

    const numValue = parseFloat(value);
    if (isNaN(numValue)) return;

    if (category === "position") {
      selectedObject.position[axis] = numValue;
    } else if (category === "rotation") {
      selectedObject.rotation[axis] = (numValue * Math.PI) / 180;
    } else if (category === "scale") {
      selectedObject.scale[axis] = numValue;
    }

    updateObjectProperties(selectedObject);
  };

  useEffect(() => {
    if (transformControlsRef.current) {
      transformControlsRef.current.setMode(transformMode);
    }
  }, [transformMode]);

  return (
    <div className="w-full h-screen bg-zinc-950 text-zinc-100 flex flex-col overflow-hidden font-['JetBrains_Mono',monospace]">
      {/* Top Toolbar */}
      <div className="bg-zinc-900 border-b border-zinc-800 p-2 flex items-center gap-1 shadow-lg">
        <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
          <button
            className="p-2 hover:bg-zinc-800 rounded transition-colors"
            title="File Menu"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          </button>
          <label
            className="p-2 hover:bg-zinc-800 rounded cursor-pointer transition-colors"
            title="Import"
          >
            <Upload className="w-5 h-5" />
            <input
              type="file"
              className="hidden"
              onChange={loadFile}
              accept=".gltf,.glb,.dwg"
            />
          </label>
          <button
            className="p-2 hover:bg-zinc-800 rounded transition-colors"
            title="Export"
          >
            <Download className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
          <button
            onClick={() => setTransformMode("translate")}
            className={`p-2 rounded transition-colors ${transformMode === "translate" ? "bg-blue-600 text-white" : "hover:bg-zinc-800"}`}
            title="Move (G)"
          >
            <Move className="w-5 h-5" />
          </button>
          <button
            onClick={() => setTransformMode("rotate")}
            className={`p-2 rounded transition-colors ${transformMode === "rotate" ? "bg-blue-600 text-white" : "hover:bg-zinc-800"}`}
            title="Rotate (R)"
          >
            <RotateCw className="w-5 h-5" />
          </button>
          <button
            onClick={() => setTransformMode("scale")}
            className={`p-2 rounded transition-colors ${transformMode === "scale" ? "bg-blue-600 text-white" : "hover:bg-zinc-800"}`}
            title="Scale (S)"
          >
            <Maximize2 className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
          <button
            onClick={duplicateSelected}
            className="p-2 hover:bg-zinc-800 rounded transition-colors"
            title="Duplicate (Shift+D)"
          >
            <Copy className="w-5 h-5" />
          </button>
          <button
            onClick={deleteSelected}
            className="p-2 hover:bg-red-900/50 hover:text-red-400 rounded transition-colors"
            title="Delete (X)"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-2">
          <div className="relative" data-add-menu="root">
            <button
              onClick={() => setIsAddMenuOpen((v) => !v)}
              className="p-2 hover:bg-zinc-800 rounded flex items-center gap-1 transition-colors"
              title="Add"
            >
              <Box className="w-5 h-5" />
              <span className="text-xs">Add</span>
            </button>
            {isAddMenuOpen && (
              <div className="absolute top-full left-0 mt-1 bg-zinc-800 border border-zinc-700 rounded shadow-xl z-50 min-w-[140px]">
                <button
                  onClick={() => addPrimitive("cube")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Cube
                </button>
                <button
                  onClick={() => addPrimitive("sphere")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Sphere
                </button>
                <button
                  onClick={() => addPrimitive("cylinder")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Cylinder
                </button>
                <button
                  onClick={() => addPrimitive("plane")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Plane
                </button>
                <button
                  onClick={() => addPrimitive("torus")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Torus
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex-1"></div>

        <div className="flex items-center gap-2 px-2 text-xs">
          <span className="text-zinc-500">Frame: {currentFrame}</span>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="p-1 hover:bg-zinc-800 rounded"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar - Outliner */}
        <div className="w-64 bg-zinc-900 border-r border-zinc-800 flex flex-col">
          <div className="p-3 border-b border-zinc-800 font-semibold text-sm flex items-center gap-2">
            <Layers className="w-4 h-4" />
            Outliner
          </div>
          <div className="flex-1 overflow-y-auto">
            {objects.map((obj) => (
              <div
                key={obj.id}
                onClick={() => selectObject(obj.object)}
                className={`px-3 py-2 flex items-center justify-between cursor-pointer transition-colors ${
                  selectedObject?.uuid === obj.id
                    ? "bg-blue-600 text-white"
                    : "hover:bg-zinc-800"
                }`}
              >
                <div className="flex items-center gap-2 text-sm">
                  <Box className="w-4 h-4" />
                  <span>{obj.name}</span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleObjectVisibility(obj.id);
                  }}
                  className="p-1 hover:bg-zinc-700 rounded"
                >
                  {obj.visible ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Viewport */}
        <div className="flex-1 relative bg-zinc-950">
          <div ref={mountRef} className="w-full h-full" />

          {/* Viewport Controls */}
          <div className="absolute top-4 right-4 bg-zinc-900/90 backdrop-blur border border-zinc-800 rounded-lg p-2 flex flex-col gap-1">
            <button
              onClick={() => setShowGrid(!showGrid)}
              className={`p-2 rounded ${showGrid ? "bg-blue-600" : "hover:bg-zinc-800"}`}
              title="Toggle Grid"
            >
              <Grid3x3 className="w-4 h-4" />
            </button>
            <button
              onClick={zoomIn}
              className="p-2 hover:bg-zinc-800 rounded"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={zoomOut}
              className="p-2 hover:bg-zinc-800 rounded"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
          </div>

          {/* View Mode Indicator */}
          <div className="absolute bottom-4 left-4 bg-zinc-900/90 backdrop-blur border border-zinc-800 rounded px-3 py-1 text-xs">
            Perspective View
          </div>
        </div>

        {/* Right Sidebar - Properties */}
        <div className="w-72 bg-zinc-900 border-l border-zinc-800 flex flex-col overflow-y-auto">
          <div className="p-3 border-b border-zinc-800 font-semibold text-sm flex items-center gap-2">
            <Settings className="w-4 h-4" />
            Properties
          </div>

          {selectedObject ? (
            <div className="p-4 space-y-4">
              <div>
                <h3 className="text-sm font-semibold mb-3 text-blue-400">
                  Transform
                </h3>

                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-zinc-400 mb-1 block">
                      Location
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {["x", "y", "z"].map((axis) => (
                        <div key={axis}>
                          <label className="text-xs text-zinc-500">
                            {axis.toUpperCase()}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={objectProperties.position[axis]}
                            onChange={(e) =>
                              updatePropertyValue(
                                "position",
                                axis,
                                e.target.value,
                              )
                            }
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-zinc-400 mb-1 block">
                      Rotation
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {["x", "y", "z"].map((axis) => (
                        <div key={axis}>
                          <label className="text-xs text-zinc-500">
                            {axis.toUpperCase()}
                          </label>
                          <input
                            type="number"
                            step="1"
                            value={objectProperties.rotation[axis]}
                            onChange={(e) =>
                              updatePropertyValue(
                                "rotation",
                                axis,
                                e.target.value,
                              )
                            }
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-zinc-400 mb-1 block">
                      Scale
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {["x", "y", "z"].map((axis) => (
                        <div key={axis}>
                          <label className="text-xs text-zinc-500">
                            {axis.toUpperCase()}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={objectProperties.scale[axis]}
                            onChange={(e) =>
                              updatePropertyValue("scale", axis, e.target.value)
                            }
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-800">
                <h3 className="text-sm font-semibold mb-2 text-blue-400">
                  Material
                </h3>
                <div className="space-y-2">
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">
                      Base Color
                    </label>
                    <input
                      type="color"
                      value={materialProperties.color}
                      onChange={(e) =>
                        applyMaterialChange({
                          ...materialProperties,
                          color: e.target.value,
                        })
                      }
                      className="w-full h-8 rounded bg-zinc-800 border border-zinc-700"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">
                      Metallic
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={materialProperties.metalness}
                      onChange={(e) =>
                        applyMaterialChange({
                          ...materialProperties,
                          metalness: e.target.value,
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">
                      Roughness
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={materialProperties.roughness}
                      onChange={(e) =>
                        applyMaterialChange({
                          ...materialProperties,
                          roughness: e.target.value,
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 text-sm text-zinc-500 text-center">
              Select an object to view properties
            </div>
          )}
        </div>
      </div>

      {/* Bottom Timeline */}
      <div className="bg-zinc-900 border-t border-zinc-800 p-2 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <button className="p-1 hover:bg-zinc-800 rounded">
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="p-1 hover:bg-zinc-800 rounded"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
          </button>
          <button className="p-1 hover:bg-zinc-800 rounded">
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 bg-zinc-800 h-8 rounded relative">
          <div className="absolute inset-0 flex items-center px-2">
            <div className="w-full h-1 bg-zinc-700 rounded">
              <div
                className="h-full bg-blue-600 rounded"
                style={{ width: "0%" }}
              ></div>
            </div>
          </div>
        </div>

        <div className="text-xs text-zinc-400">0 / 250</div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap');
        
        input[type="range"] {
          -webkit-appearance: none;
          appearance: none;
          background: transparent;
          cursor: pointer;
        }
        
        input[type="range"]::-webkit-slider-track {
          background: #3f3f46;
          height: 4px;
          border-radius: 2px;
        }
        
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          background: #3b82f6;
          height: 14px;
          width: 14px;
          border-radius: 50%;
          margin-top: -5px;
        }
        
        input[type="range"]::-moz-range-track {
          background: #3f3f46;
          height: 4px;
          border-radius: 2px;
        }
        
        input[type="range"]::-moz-range-thumb {
          background: #3b82f6;
          height: 14px;
          width: 14px;
          border-radius: 50%;
          border: none;
        }

        input[type="number"]::-webkit-inner-spin-button,
        input[type="number"]::-webkit-outer-spin-button {
          opacity: 1;
        }
      `}</style>
    </div>
  );
}
