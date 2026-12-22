import * as THREE from "three";

export interface RoadSpline {
  id: string;
  points: THREE.Vector3[];
  width: number;
  type: "highway" | "main-road" | "street" | "mountain-pass";
  divisions?: number;
}

export interface RoadSegment {
  mesh: THREE.Mesh;
  spline: THREE.CatmullRomCurve3;
  bounds: THREE.Box3;
}

export class RoadBuilder {
  /**
   * Build a road mesh from a spline curve
   */
  static buildRoad(
    spline: RoadSpline,
    asphaltTexture?: THREE.Texture,
  ): RoadSegment {
    const curve = new THREE.CatmullRomCurve3(spline.points, false, "catmullrom", 0.2);
    const divisions = spline.divisions ?? 200;
    
    const mesh = this.createRoadRibbon(curve, spline.width, divisions, asphaltTexture);
    mesh.name = `road_${spline.id}`;
    
    const bounds = new THREE.Box3().setFromObject(mesh);
    
    return {
      mesh,
      spline: curve,
      bounds,
    };
  }

  /**
   * Create a ribbon mesh following a curve
   */
  private static createRoadRibbon(
    curve: THREE.CatmullRomCurve3,
    width: number,
    divisions: number,
    texture?: THREE.Texture,
  ): THREE.Mesh {
    const points = curve.getSpacedPoints(divisions);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    
    let distance = 0;

    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      const tangent = curve.getTangentAt(i / divisions).normalize();
      
      // Calculate perpendicular vector (right side of road)
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      
      // Create left and right edge points
      const left = point.clone().addScaledVector(right, -width / 2);
      const right_point = point.clone().addScaledVector(right, width / 2);
      
      // Sample terrain height at these points (future: query terrain)
      left.y = 0.05;
      right_point.y = 0.05;
      
      positions.push(left.x, left.y, left.z);
      positions.push(right_point.x, right_point.y, right_point.z);
      
      if (i > 0) {
        distance += point.distanceTo(points[i - 1]);
      }
      
      // UV mapping for texture tiling
      uvs.push(0, distance / (width * 2));
      uvs.push(1, distance / (width * 2));
      
      // Create triangles
      if (i < points.length - 1) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    // Road material
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      color: 0x3a3d3d,
      roughness: 0.9,
      metalness: 0.02,
    });

    if (texture) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
    }

    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    
    return mesh;
  }

  /**
   * Add lane markings to a road
   */
  static addLaneMarkings(
    curve: THREE.CatmullRomCurve3,
    width: number,
    group: THREE.Group,
  ): void {
    const divisions = 100;
    const dashLength = 4;
    const dashGap = 6;
    const dashWidth = 0.15;

    // Center line dashes
    const dashGeometry = new THREE.PlaneGeometry(dashWidth, dashLength);
    dashGeometry.rotateX(-Math.PI / 2);
    
    const dashMaterial = new THREE.MeshBasicMaterial({
      color: 0xf5e6a0,
      side: THREE.DoubleSide,
    });

    let distance = 0;
    const points = curve.getSpacedPoints(divisions);
    
    for (let i = 0; i < points.length - 1; i++) {
      const point = points[i];
      const nextPoint = points[i + 1];
      const segmentLength = point.distanceTo(nextPoint);
      
      distance += segmentLength;
      
      // Place dash if we're in a dash section
      if (Math.floor(distance / (dashLength + dashGap)) % 2 === 0) {
        const tangent = curve.getTangentAt(i / divisions).normalize();
        const angle = Math.atan2(tangent.x, tangent.z);
        
        const dash = new THREE.Mesh(dashGeometry, dashMaterial);
        dash.position.copy(point);
        dash.position.y = 0.08;
        dash.rotation.y = angle;
        
        group.add(dash);
      }
    }

    // Edge lines (solid)
    const edgeMaterial = new THREE.MeshBasicMaterial({
      color: 0xe0ddc8,
      side: THREE.DoubleSide,
    });

    for (const side of [-1, 1]) {
      const edgePoints: THREE.Vector3[] = [];
      
      for (let i = 0; i < points.length; i++) {
        const point = points[i];
        const tangent = curve.getTangentAt(i / (points.length - 1)).normalize();
        const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        
        const edgePoint = point.clone().addScaledVector(right, side * (width / 2 - 0.3));
        edgePoint.y = 0.08;
        edgePoints.push(edgePoint);
      }
      
      const edgeCurve = new THREE.CatmullRomCurve3(edgePoints, false);
      const edgeGeometry = new THREE.TubeGeometry(edgeCurve, 100, 0.08, 4, false);
      const edgeMesh = new THREE.Mesh(edgeGeometry, edgeMaterial);
      
      group.add(edgeMesh);
    }
  }

  /**
   * Add road props (guardrails, signs, etc.)
   */
  static addRoadProps(
    curve: THREE.CatmullRomCurve3,
    width: number,
    type: RoadSpline["type"],
    group: THREE.Group,
  ): void {
    if (type === "highway" || type === "mountain-pass") {
      this.addGuardrails(curve, width, group);
    }
  }

  /**
   * Add guardrails along the road
   */
  private static addGuardrails(
    curve: THREE.CatmullRomCurve3,
    width: number,
    group: THREE.Group,
  ): void {
    const postGeometry = new THREE.CylinderGeometry(0.08, 0.1, 1.2, 8);
    const railGeometry = new THREE.BoxGeometry(0.1, 0.12, 2);
    
    const metalMaterial = new THREE.MeshStandardMaterial({
      color: 0x8d9b98,
      metalness: 0.7,
      roughness: 0.4,
    });

    const points = curve.getSpacedPoints(50);
    
    for (const side of [-1, 1]) {
      for (let i = 0; i < points.length; i += 2) {
        const point = points[i];
        const tangent = curve.getTangentAt(i / (points.length - 1)).normalize();
        const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        
        const postPos = point.clone().addScaledVector(right, side * (width / 2 + 1));
        postPos.y = 0.6;
        
        const post = new THREE.Mesh(postGeometry, metalMaterial);
        post.position.copy(postPos);
        post.castShadow = true;
        
        group.add(post);
      }
    }
  }

  /**
   * Create a road network from multiple splines
   */
  static buildRoadNetwork(
    splines: RoadSpline[],
    asphaltTexture?: THREE.Texture,
  ): THREE.Group {
    const network = new THREE.Group();
    network.name = "road-network";

    for (const spline of splines) {
      const segment = this.buildRoad(spline, asphaltTexture);
      network.add(segment.mesh);

      const markingsGroup = new THREE.Group();
      this.addLaneMarkings(segment.spline, spline.width, markingsGroup);
      network.add(markingsGroup);

      const propsGroup = new THREE.Group();
      this.addRoadProps(segment.spline, spline.width, spline.type, propsGroup);
      network.add(propsGroup);
    }

    return network;
  }

  /**
   * Generate a simple test road network
   */
  static generateTestNetwork(): RoadSpline[] {
    // Simple loop for testing
    const radius = 400;
    const points: THREE.Vector3[] = [];
    const segments = 12;

    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      points.push(
        new THREE.Vector3(
          Math.cos(angle) * radius,
          Math.sin(angle * 2) * 20, // Some elevation changes
          Math.sin(angle) * radius,
        ),
      );
    }

    return [
      {
        id: "test-loop",
        points,
        width: 16,
        type: "main-road",
        divisions: 300,
      },
    ];
  }
}
