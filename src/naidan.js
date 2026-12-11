import * as THREE from 'three';

function createBodyTexture() {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Rich warm golden egg-yolk gradient calibrated for ACESFilmic tone mapping
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0.0, '#ffca36');
  grad.addColorStop(0.26, '#ffb71c');
  grad.addColorStop(0.58, '#f5a30c');
  grad.addColorStop(0.84, '#e08606');
  grad.addColorStop(1.0, '#c26904');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle organic matte micro-grain
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 5;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n * 0.85));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n * 0.4));
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Generates an equirectangular eye texture.
 * Because SphereGeometry maps U across 2*PI and V across PI,
 * we scale X by 0.5 around (cx, cy) so circles on the texture project as
 * geometrically perfect circles on the front of the 3D eyeball!
 */
function createEyeTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Dark mossy green outer edge (blends cleanly into the eye recess)
  ctx.fillStyle = '#3b6422';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  // Angular radius on sphere: V spans PI, so 0.34 * size ≈ 61 degrees
  const irisR = size * 0.34;
  const pupilR = size * 0.155;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.5, 1.0); // Equirectangular aspect correction for perfect circles!

  // Soft outer dark limbus ring
  const limbusGrad = ctx.createRadialGradient(0, 0, irisR * 0.72, 0, 0, irisR * 1.05);
  limbusGrad.addColorStop(0.0, '#629c3a');
  limbusGrad.addColorStop(0.74, '#4d822b');
  limbusGrad.addColorStop(0.92, '#33591b');
  limbusGrad.addColorStop(1.0, '#2a4a16');
  ctx.fillStyle = limbusGrad;
  ctx.beginPath();
  ctx.arc(0, 0, irisR * 1.05, 0, Math.PI * 2);
  ctx.fill();

  // Vibrant mossy/olive green iris matching reference
  const irisGrad = ctx.createRadialGradient(
    -irisR * 0.08,
    -irisR * 0.1,
    pupilR * 0.85,
    0,
    0,
    irisR * 0.94
  );
  irisGrad.addColorStop(0.0, '#82be4d');
  irisGrad.addColorStop(0.45, '#649e39');
  irisGrad.addColorStop(0.82, '#497d28');
  irisGrad.addColorStop(1.0, '#365e1d');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(0, 0, irisR * 0.94, 0, Math.PI * 2);
  ctx.fill();

  // Subtle radial iris fibers
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(182, 232, 128, 0.14)' : 'rgba(32, 60, 15, 0.14)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * pupilR * 1.02, Math.sin(angle) * pupilR * 1.02);
    ctx.lineTo(Math.cos(angle) * irisR * 0.88, Math.sin(angle) * irisR * 0.88);
    ctx.stroke();
  }

  // Deep pure black round pupil
  ctx.fillStyle = '#040504';
  ctx.beginPath();
  ctx.arc(0, 0, pupilR, 0, Math.PI * 2);
  ctx.fill();

  // Crisp studio catchlight on upper-left of iris/pupil border (matching reference)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.beginPath();
  ctx.arc(-pupilR * 0.72, -pupilR * 0.72, pupilR * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const BODY_HEIGHT = 2.22;

/**
 * Balanced chubby pear-egg silhouette matching the reference image:
 * smooth dome on top, plump bottom-heavy belly, smooth resting base.
 */
function sampleBodyProfile(steps = 96) {
  const controlPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.415, 0.005),
    new THREE.Vector2(0.675, 0.09),
    new THREE.Vector2(0.85, 0.295),
    new THREE.Vector2(0.94, 0.60),
    new THREE.Vector2(0.95, 0.92),
    new THREE.Vector2(0.895, 1.27),
    new THREE.Vector2(0.78, 1.60),
    new THREE.Vector2(0.61, 1.89),
    new THREE.Vector2(0.405, 2.09),
    new THREE.Vector2(0.195, 2.195),
    new THREE.Vector2(0.0, BODY_HEIGHT),
  ];

  const curve = new THREE.SplineCurve(controlPts);
  const points = curve.getPoints(steps);
  points[0].set(0, 0);
  points[points.length - 1].set(0, BODY_HEIGHT);
  return points;
}

function getBodyRadiusAtY(profilePoints, yTarget) {
  for (let i = 0; i < profilePoints.length - 1; i++) {
    const a = profilePoints[i];
    const b = profilePoints[i + 1];
    if (yTarget >= a.y && yTarget <= b.y) {
      const t = (yTarget - a.y) / Math.max(1e-5, b.y - a.y);
      return THREE.MathUtils.lerp(a.x, b.x, t);
    }
  }
  return 0.5;
}

export class NaidanCharacter {
  constructor() {
    this.root = new THREE.Group();
    this.bouncePivot = new THREE.Group();
    this.root.add(this.bouncePivot);

    this.hitTargets = [];

    this._buildModel();
    this._initAnimationState();
  }

  _buildModel() {
    const profilePoints = sampleBodyProfile(96);
    const bodyGeo = new THREE.LatheGeometry(profilePoints, 96);
    bodyGeo.computeVertexNormals();

    const bodyTexture = createBodyTexture();
    bodyTexture.flipY = false;

    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: bodyTexture,
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color('#ffe99c'),
      envMapIntensity: 0.45,
    });

    this.bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.bodyMesh.scale.set(1.0, 1.0, 0.96);
    this.bouncePivot.add(this.bodyMesh);
    this.hitTargets.push(this.bodyMesh);

    // --- Eyes (flush, round glossy green eyes with black pupils) ---
    const eyeY = 1.67;
    const eyeRAtY = getBodyRadiusAtY(profilePoints, eyeY) * 0.96;
    const eyeAngle = 0.44;
    const eyeRadius = 0.145;

    const eyeTex = createEyeTexture();
    const eyeMat = new THREE.MeshPhysicalMaterial({
      map: eyeTex,
      roughness: 0.22,
      metalness: 0.0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.14,
    });

    // Eyelid material matching the upper-face golden yellow seamlessly
    const eyelidMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#fbc028'),
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.25,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color('#ffe99c'),
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    });

    this.eyes = [];
    for (const side of [-1, 1]) {
      const socketGroup = new THREE.Group();
      const angle = side * eyeAngle;
      // Embed deeply enough that the round green iris sits flush & smooth against the yellow skin
      const embedDepth = eyeRadius * 0.72;
      const rCenter = eyeRAtY - embedDepth;
      const ex = Math.sin(angle) * rCenter * 1.04;
      const ez = Math.cos(angle) * rCenter;

      socketGroup.position.set(ex, eyeY, ez);
      socketGroup.rotation.y = angle * 0.56;
      socketGroup.rotation.x = -0.15;

      // Rotating eyeball pivot
      const eyeballPivot = new THREE.Group();
      const eyeballGeo = new THREE.SphereGeometry(eyeRadius, 40, 40);
      const eyeballMesh = new THREE.Mesh(eyeballGeo, eyeMat);
      eyeballMesh.rotation.y = -Math.PI / 2;
      eyeballPivot.add(eyeballMesh);
      socketGroup.add(eyeballPivot);
      this.hitTargets.push(eyeballMesh);

      // Hidden upper & lower eyelid shells (invisible at rest, sweep seamlessly during blink)
      const lidRadius = eyeRadius * 1.04;
      const upperLidGeo = new THREE.SphereGeometry(
        lidRadius,
        24,
        16,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.54
      );
      const upperLid = new THREE.Mesh(upperLidGeo, eyelidMat);
      upperLid.rotation.x = -Math.PI * 0.56;
      upperLid.visible = false;
      socketGroup.add(upperLid);

      const lowerLidGeo = new THREE.SphereGeometry(
        lidRadius * 0.995,
        24,
        16,
        0,
        Math.PI * 2,
        Math.PI * 0.46,
        Math.PI * 0.54
      );
      const lowerLid = new THREE.Mesh(lowerLidGeo, eyelidMat);
      lowerLid.rotation.x = Math.PI * 0.56;
      lowerLid.visible = false;
      socketGroup.add(lowerLid);

      this.bouncePivot.add(socketGroup);
      this.eyes.push({
        pivot: eyeballPivot,
        upperLid,
        lowerLid,
      });
    }

    // --- Mouth (subtle, cute soft smile crease & gentle peach-tan lower lip) ---
    const mouthY = 1.49;
    const mouthZ = getBodyRadiusAtY(profilePoints, mouthY) * 0.96;

    this.mouthGroup = new THREE.Group();
    this.mouthGroup.position.set(0, mouthY, mouthZ - 0.028);
    this.mouthGroup.rotation.x = -0.04;

    // Gentle integrated upper lip swell (blends smoothly into the yellow face)
    const upperLipMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f7b51f'),
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.25,
      sheenColor: new THREE.Color('#ffe99c'),
      envMapIntensity: 0.45,
    });
    const upperLipGeo = new THREE.SphereGeometry(0.15, 28, 20);
    upperLipGeo.scale(1.18, 0.20, 0.34);
    this.upperLip = new THREE.Mesh(upperLipGeo, upperLipMat);
    this.upperLip.position.set(0, 0.008, 0.012);
    this.mouthGroup.add(this.upperLip);

    // Inner mouth dark cavity (tucked thin when smiling, opens smoothly when speaking)
    const cavityMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5a3016'),
      roughness: 0.92,
      metalness: 0.0,
    });
    const cavityGeo = new THREE.SphereGeometry(0.12, 24, 16);
    cavityGeo.scale(1.12, 0.16, 0.24);
    this.mouthCavity = new THREE.Mesh(cavityGeo, cavityMat);
    this.mouthCavity.position.set(0, -0.006, 0.016);
    this.mouthGroup.add(this.mouthCavity);

    // Soft peach-tan lower lip tucked right below the smile line
    const lowerLipMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d9a473'),
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.35,
    });
    this.lowerLipPivot = new THREE.Group();
    this.lowerLipPivot.position.set(0, -0.008, -0.008);

    const lowerLipGeo = new THREE.SphereGeometry(0.124, 24, 18);
    lowerLipGeo.scale(1.10, 0.15, 0.32);
    const lowerLipMesh = new THREE.Mesh(lowerLipGeo, lowerLipMat);
    lowerLipMesh.position.set(0, -0.002, 0.024);
    this.lowerLipPivot.add(lowerLipMesh);

    // Clean, delicate smile crease hugging the curved face contour
    const smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.155, 0.006, 0.002),
      new THREE.Vector3(-0.08, -0.012, 0.044),
      new THREE.Vector3(0.0, -0.018, 0.056),
      new THREE.Vector3(0.08, -0.012, 0.044),
      new THREE.Vector3(0.155, 0.006, 0.002),
    ]);
    const smileGeo = new THREE.TubeGeometry(smileCurve, 28, 0.0052, 8, false);
    const smileLine = new THREE.Mesh(smileGeo, cavityMat);
    this.mouthGroup.add(smileLine);

    this.mouthGroup.add(this.lowerLipPivot);
    this.bouncePivot.add(this.mouthGroup);
  }

  _initAnimationState() {
    this.elapsed = 0;

    // --- Jump & Spring-Charge Squash-Stretch Physics ---
    this.jumpY = 0;
    this.jumpVelY = 0;
    this.isAirborne = false;
    this.isCharging = false;
    this.charge = 0; // 0..1 (capped)
    this.chargeDuration = 1.25; // seconds to reach full charge cap
    this.tiltZ = 0;
    this.tiltTargetZ = 0;

    this.squash = 0;
    this.squashVel = 0;

    // --- Eye Random Glance ---
    this.glanceTimer = 1.8 + Math.random() * 2.2;
    this.glanceHoldTimer = 0;
    this.glanceTargetX = 0;
    this.glanceTargetY = 0;
    this.glanceCurX = 0;
    this.glanceCurY = 0;

    // --- Eye Pointer Follow ---
    this.pointerTargetX = 0;
    this.pointerTargetY = 0;
    this.pointerCurX = 0;
    this.pointerCurY = 0;

    // --- Blink ---
    this.blinkTimer = 2.6 + Math.random() * 3.0;
    this.blinkProgress = -1;
    this.blinkDuration = 0.145;
    this.doubleBlinkQueued = false;

    // --- Mouth Lip-Sync ---
    this.mouthOpen = 0;
  }

  setPointerNDC(nx, ny) {
    this.pointerTargetY = THREE.MathUtils.clamp(nx, -1, 1) * 0.22;
    this.pointerTargetX = THREE.MathUtils.clamp(-ny, -1, 1) * 0.15;
  }

  startCharge() {
    this.isCharging = true;
    this.charge = 0;
    // Immediately compress downward like a spring on press!
    this.squashVel = Math.min(this.squashVel, 0) - 5.2;
    this.tiltTargetZ = 0;
  }

  releaseCharge() {
    if (!this.isCharging) return;
    this.isCharging = false;

    const power = Math.min(1, Math.max(0, this.charge));
    // Smooth ease-out curve with clear upper cap so max charge feels mighty but controlled
    const easedPower = Math.pow(power, 0.85);
    const baseJumpVel = 5.4;
    const maxJumpVel = 9.8; // capped max height

    this.isAirborne = true;
    this.jumpVelY = THREE.MathUtils.lerp(baseJumpVel, maxJumpVel, easedPower);
    this.squashVel = THREE.MathUtils.lerp(6.4, 12.2, easedPower);
    this.tiltTargetZ = (Math.random() - 0.5) * THREE.MathUtils.lerp(0.14, 0.24, easedPower);
    this.charge = 0;
  }

  update(dt, voiceLevel = 0) {
    this.elapsed += dt;

    // 1. Spring-Charge Compression & Elastic Jump Physics
    if (this.isCharging) {
      // Accumulate charge smoothly up to hard cap 1.0
      this.charge = Math.min(1, this.charge + dt / this.chargeDuration);

      // If pressed while airborne, pull smoothly back down toward the ground
      if (this.isAirborne) {
        this.jumpVelY -= 28 * dt;
        this.jumpY += this.jumpVelY * dt;
        if (this.jumpY <= 0) {
          this.jumpY = 0;
          this.jumpVelY = 0;
          this.isAirborne = false;
        }
      }

      // Target downward spring compression deepens with charge (capped around -0.42)
      const eased = 1 - Math.pow(1 - this.charge, 1.8);
      const targetSquash = -0.15 - 0.27 * eased;
      const chargeStiffness = 190;
      const chargeDamping = 18;
      const acc = chargeStiffness * (targetSquash - this.squash) - chargeDamping * this.squashVel;
      this.squashVel += acc * dt;
      this.squash += this.squashVel * dt;
    } else {
      if (this.isAirborne) {
        const gravity = -19.5;
        this.jumpVelY += gravity * dt;
        this.jumpY += this.jumpVelY * dt;

        const airTargetSquash = THREE.MathUtils.clamp(this.jumpVelY * 0.032, -0.09, 0.26);
        this.squashVel += (airTargetSquash - this.squash) * 90 * dt;

        if (this.jumpY <= 0) {
          this.jumpY = 0;
          const impactSpeed = Math.abs(this.jumpVelY);
          this.jumpVelY = 0;
          this.isAirborne = false;
          this.tiltTargetZ = 0;
          this.squash = -Math.min(0.32, impactSpeed * 0.042);
          this.squashVel = -Math.min(7.5, impactSpeed * 0.85);
        }
      }

      const stiffness = 210;
      const damping = 12.5;
      const springAcc = -stiffness * this.squash - damping * this.squashVel;
      this.squashVel += springAcc * dt;
      this.squash += this.squashVel * dt;
    }

    const idleBreath = this.isCharging ? 0 : Math.sin(this.elapsed * 2.1) * 0.007;
    // Subtle spring-tension quiver when near max charge
    const chargeTremor =
      this.isCharging && this.charge > 0.55
        ? Math.sin(this.elapsed * 52) * 0.011 * ((this.charge - 0.55) / 0.45)
        : 0;

    const sy = Math.max(0.54, 1.0 + this.squash + idleBreath);
    const sxz = 1.0 / Math.sqrt(sy);

    this.bouncePivot.position.y = this.jumpY;
    this.bouncePivot.position.x = chargeTremor;
    this.bouncePivot.scale.set(sxz, sy, sxz);

    this.tiltZ = THREE.MathUtils.lerp(this.tiltZ, this.tiltTargetZ, Math.min(1, dt * 10));
    this.bouncePivot.rotation.z = this.tiltZ;

    // 2. Random Eye Glance + Pointer Follow
    if (this.glanceHoldTimer > 0) {
      this.glanceHoldTimer -= dt;
      if (this.glanceHoldTimer <= 0) {
        this.glanceTargetX = 0;
        this.glanceTargetY = 0;
        this.glanceTimer = 2.0 + Math.random() * 3.2;
      }
    } else {
      this.glanceTimer -= dt;
      if (this.glanceTimer <= 0) {
        const dirAngle = Math.random() * Math.PI * 2;
        const magnitude = 0.20 + Math.random() * 0.22;
        this.glanceTargetY = Math.cos(dirAngle) * magnitude;
        this.glanceTargetX = Math.sin(dirAngle) * magnitude * 0.72;
        this.glanceHoldTimer = 0.45 + Math.random() * 0.95;
      }
    }

    const glanceLerp = Math.min(1, dt * 13);
    this.glanceCurX = THREE.MathUtils.lerp(this.glanceCurX, this.glanceTargetX, glanceLerp);
    this.glanceCurY = THREE.MathUtils.lerp(this.glanceCurY, this.glanceTargetY, glanceLerp);

    const pointerLerp = Math.min(1, dt * 7);
    this.pointerCurX = THREE.MathUtils.lerp(this.pointerCurX, this.pointerTargetX, pointerLerp);
    this.pointerCurY = THREE.MathUtils.lerp(this.pointerCurY, this.pointerTargetY, pointerLerp);

    const finalEyeX = THREE.MathUtils.clamp(this.glanceCurX + this.pointerCurX * 0.65, -0.36, 0.36);
    const finalEyeY = THREE.MathUtils.clamp(this.glanceCurY + this.pointerCurY * 0.75, -0.42, 0.42);

    // 3. Occasional Quick Blink
    let blinkClose = 0;
    if (this.blinkProgress >= 0) {
      this.blinkProgress += dt / this.blinkDuration;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = -1;
        if (this.doubleBlinkQueued) {
          this.doubleBlinkQueued = false;
          this.blinkTimer = 0.12;
        } else {
          this.blinkTimer = 2.8 + Math.random() * 3.8;
          this.doubleBlinkQueued = Math.random() < 0.18;
        }
      } else {
        blinkClose = Math.sin(this.blinkProgress * Math.PI);
        blinkClose = Math.pow(blinkClose, 0.75);
      }
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkProgress = 0;
      }
    }

    for (const eye of this.eyes) {
      eye.pivot.rotation.x = finalEyeX;
      eye.pivot.rotation.y = finalEyeY;

      eye.upperLid.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.56, 0.04, blinkClose);
      eye.lowerLid.rotation.x = THREE.MathUtils.lerp(Math.PI * 0.56, -0.04, blinkClose);
      eye.upperLid.visible = blinkClose > 0.02;
      eye.lowerLid.visible = blinkClose > 0.02;
    }

    // 4. Mouth Lip-Sync Animation
    const targetMouth = THREE.MathUtils.clamp(voiceLevel, 0, 1);
    const mouthSpeed = targetMouth > this.mouthOpen ? 24 : 14;
    this.mouthOpen = THREE.MathUtils.lerp(this.mouthOpen, targetMouth, Math.min(1, dt * mouthSpeed));

    this.lowerLipPivot.position.y = -0.008 - this.mouthOpen * 0.056;
    this.lowerLipPivot.rotation.x = this.mouthOpen * 0.42;
    this.upperLip.position.y = 0.008 + this.mouthOpen * 0.014;
    this.mouthCavity.scale.set(1.0 + this.mouthOpen * 0.08, 1.0 + this.mouthOpen * 2.4, 1.0);
    this.mouthCavity.position.y = -0.006 - this.mouthOpen * 0.018;

    return this.jumpY;
  }
}
